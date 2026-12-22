using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class ConsoleAudit
    {
        [Serializable]
        public sealed class Pattern
        {
            public string pattern = "";
            public string reason = "";
            public string docs = "";
        }

        [Serializable]
        public sealed class Normalizer
        {
            public string pattern = "";
            public string replacement = "";
        }

        [Serializable]
        public sealed class Rules
        {
            public int maxLogBytes = 0;
            public string reload = "";
            public string severity = "";
            public string error = "";
            public string stackSeverity = "";
            public string logStack = "";
            public string reportStart = "";
            public string reportEnd = "";
            public string stackLine = "";
            public string ours = "";
            public Normalizer[] normalizers = Array.Empty<Normalizer>();
            public Pattern[] noise = Array.Empty<Pattern>();
            public string knownWarningsFile = "";
            public string acceptedFile = "";
            public string acceptRule = "";
        }

        [Serializable]
        sealed class KnownWarnings
        {
            public Pattern[] patterns = Array.Empty<Pattern>();
        }

        public sealed class Group
        {
            public string Id;
            public string Message;
            public string Category;
            public string Severity;
            public string Reason;
            public int Count;
        }

        public sealed class Result
        {
            public readonly List<Group> Groups = new List<Group>();
            public int Failures => Groups.Count(group => group.Category == "ours" || group.Category == "unknown");
            public string Text => "Console audit since last domain reload (optional report, never a build gate):\n" +
                string.Join("\n", new[] { "ours", "knownNoise", "accepted", "unknown" }.Select(category =>
                    $"{category}: {Groups.Where(group => group.Category == category).Sum(group => group.Count)} messages, " +
                    $"{Groups.Count(group => group.Category == category)} groups")) + "\n" +
                string.Join("\n", Groups.Select(group => $"- {group.Category} {group.Severity} x{group.Count}: {group.Message}\n  id: {group.Id}" +
                    (string.IsNullOrEmpty(group.Reason) ? "\n  Fix this group or accept it with a one-line reason." : $"\n  {group.Reason}"))) +
                $"\nNew unaccepted groups: {Failures}. Unlabelled native log messages without severity or a warning/error stack are not covered; read the bridge console too when stack traces are disabled.\nEnd of console audit.";
        }

        static bool Matches(string pattern, string text) => Regex.IsMatch(text, pattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        public static Rules LoadRules()
        {
            var asset = AssetDatabase.LoadAssetAtPath<TextAsset>("Packages/com.altspacevr-kit.creator-tools/Editor/ConsoleAuditRules.json");
            if (asset == null) throw new InvalidOperationException("ConsoleAuditRules.json is missing. Reinstall the kit's Unity package and rerun the console audit.");
            return JsonUtility.FromJson<Rules>(asset.text);
        }

        public static string WarningId(string message, Rules rules) => rules.normalizers.Aggregate(message,
            (value, normalizer) => Regex.Replace(value, normalizer.pattern, normalizer.replacement, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)).Trim();

        public static Result Analyze(string text, Rules rules, Pattern[] known = null, IReadOnlyDictionary<string, string> accepted = null)
        {
            var result = new Result();
            var lines = text.Replace("\r\n", "\n").Split('\n');
            var reload = Array.FindLastIndex(lines, line => Matches(rules.reload, line));
            var messageEnd = 0;
            for (var index = reload + 1; index < lines.Length; index++)
            {
                var message = lines[index].Trim();
                if (message.Length == 0 || Matches(rules.stackLine, message)) continue;
                if (Matches(rules.reportStart, message))
                {
                    while (index + 1 < lines.Length && !Matches(rules.logStack, lines[index + 1]) && !Matches(rules.reportEnd, lines[index])) index++;
                    continue;
                }
                // every line of a block ends at the same place, so the block is scanned once
                if (messageEnd <= index) messageEnd = index + 1;
                while (messageEnd < lines.Length && lines[messageEnd].Trim().Length > 0 && !Matches(rules.stackLine, lines[messageEnd]) &&
                    !Matches(rules.severity, lines[messageEnd])) messageEnd++;
                var end = messageEnd;
                while (end < lines.Length && Matches(rules.stackLine, lines[end])) end++;
                if (end == messageEnd) end = index + 1;
                else message = string.Join("\n", lines.Skip(index).Take(messageEnd - index)).Trim();
                var context = string.Join("\n", lines.Skip(index).Take(end - index));
                var stack = Regex.Match(context, rules.stackSeverity, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
                index = end - 1;
                if (!stack.Success && (Matches(rules.logStack, context) || !Matches(rules.severity, message))) continue;
                var severity = stack.Success ? (stack.Groups[1].Value.ToLowerInvariant() == "warning" ? "warning" : "error") :
                    Matches(rules.error, message) ? "error" : "warning";
                var id = WarningId(message, rules);
                string reason = null;
                accepted?.TryGetValue(id, out reason);
                var knownWarning = (known ?? Array.Empty<Pattern>()).FirstOrDefault(pattern =>
                    !string.IsNullOrWhiteSpace(pattern.reason) && Matches(pattern.pattern, message));
                var ours = Matches(rules.ours, context);
                var noise = ours ? null : rules.noise.FirstOrDefault(pattern => !string.IsNullOrWhiteSpace(pattern.reason) && Matches(pattern.pattern, context));
                var category = !string.IsNullOrWhiteSpace(reason) || knownWarning != null ? "accepted" : ours ? "ours" : noise != null ? "knownNoise" : "unknown";
                var existing = result.Groups.FirstOrDefault(group => group.Id == id && group.Category == category && group.Severity == severity);
                if (existing != null) existing.Count++;
                else result.Groups.Add(new Group { Id = id, Message = message, Category = category, Severity = severity,
                    Reason = reason ?? knownWarning?.reason ?? noise?.reason ?? "", Count = 1 });
            }
            return result;
        }

        [MenuItem("Tools/AltspaceVR-Kit/Audit console")]
        static void ShowReport() => Debug.Log(Report());

        public static string Report(string logFile = null)
        {
            var file = logFile ?? Application.consoleLogPath;
            if (!File.Exists(file)) return $"Console audit skipped: Editor.log missing at {file}. Open the intended project and read its bridge console.";
            try
            {
                var rules = LoadRules();
                var known = File.Exists(rules.knownWarningsFile) ? JsonUtility.FromJson<KnownWarnings>(File.ReadAllText(rules.knownWarningsFile)).patterns : Array.Empty<Pattern>();
                using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                var offset = Math.Max(0, stream.Length - rules.maxLogBytes);
                stream.Seek(offset, SeekOrigin.Begin);
                using var reader = new StreamReader(stream);
                if (offset > 0) reader.ReadLine();
                var text = reader.ReadToEnd();
                var partial = offset > 0 && !Matches(rules.reload, text);
                return Analyze(text, rules, known, AcceptedFindings.Reasons(rules.acceptRule, "")).Text +
                    (partial ? $"\nINCOMPLETE: only the last {rules.maxLogBytes} bytes were read; older messages since reload were skipped. Read the bridge console or audit a smaller log captured for this run. This is not a clean audit." : "");
            }
            catch (Exception error) when (error is IOException || error is ArgumentException || error is UnauthorizedAccessException || error is InvalidOperationException)
            {
                return $"Console audit failed: {error.Message}. Check log permissions and the audit JSON files, then rerun; messages have not been accepted.";
            }
        }

        public static void Accept(string message, string reason)
        {
            if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("Explain why this warning is intentional before accepting it.", nameof(reason));
            var rules = LoadRules();
            AcceptedFindings.Add(rules.acceptRule, "", WarningId(message, rules), message, reason);
        }
    }
}
