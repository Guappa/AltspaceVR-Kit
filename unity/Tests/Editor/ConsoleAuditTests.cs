using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class ConsoleAuditTests
    {
        [TestCase("Warning: texture asset_browser_world is not ready")]
        [TestCase("Serialized reference type mismatch: field '_grappleLines' expects 'LineRenderer' but the stored reference is a 'Transform'.")]
        [TestCase("Serialization depth limit 10 exceeded at 'UnityEngine.Events.ArgumentCache.m_ObjectArgument'.")]
        [TestCase("Serialization depth limit 10 exceeded.\nSerialization hierarchy:\n11: UnityEngine.Events.ArgumentCache")]
        [TestCase("Burst error BC1028: Ora.Audio.AudioMixJob uses a managed type")]
        [TestCase("Burst error BC1028: managed type is not supported\nOra.Audio.AudioMixJob:Execute ()")]
        [TestCase("Ora speaker warning: using managed audio processing")]
        [TestCase("BSStarterUpper not found, adding one.")]
        [TestCase("[Banter] Warning: internal service unavailable")]
        public void PlatformNoiseNeverHidesAssetsCode(string message)
        {
            var rules = ConsoleAudit.LoadRules();
            var log = message + "\nUnityEngine.Debug:LogWarning (object)\n";
            var platform = ConsoleAudit.Analyze(log, rules);
            Assert.AreEqual(1, platform.Groups.Count);
            Assert.AreEqual("knownNoise", platform.Groups[0].Category);
            Assert.IsNotEmpty(platform.Groups[0].Reason);
            Assert.AreEqual("ours", ConsoleAudit.Analyze(log + "World:Start () (at Assets/Game.cs:12)\n", rules).Groups[0].Category);
        }

        [TestCase("Warning: texture asset_browser_world_copy is not ready")]
        [TestCase("Serialized reference type mismatch: field '_otherLines' expects 'LineRenderer' but the stored reference is a 'Transform'.")]
        [TestCase("Serialization depth limit 10 exceeded at 'GameCache.m_ObjectArgument'.")]
        [TestCase("Burst error BC1028: Game.Audio.AudioMixJob uses a managed type")]
        [TestCase("Ora speaker warning: disconnected")]
        [TestCase("BSStarterUpper failed to load the page.")]
        [TestCase("Warning: an object named [Banter] failed")]
        public void SimilarNonPlatformDiagnosticsStayUnknown(string message)
        {
            Assert.AreEqual("unknown", ConsoleAudit.Analyze(message + "\nUnityEngine.Debug:LogWarning (object)\n", ConsoleAudit.LoadRules()).Groups[0].Category);
        }

        [Test]
        public void GroupsWarningsAfterReloadWithTheirOwningStack()
        {
            var rules = ConsoleAudit.LoadRules();
            var report = ConsoleAudit.Analyze("Warning: old error\nBegin MonoManager ReloadAssembly\nMissing item 12\nUnityEngine.Debug:LogWarning (object)\nWorld:Start () (at Assets/Game.cs:12)\n\nMissing item 44\nUnityEngine.Debug:LogWarning (object)\nWorld:Start () (at Assets/Other.cs:44)\n", rules);
            Assert.AreEqual(1, report.Groups.Count);
            Assert.AreEqual(2, report.Groups[0].Count);
            Assert.AreEqual("ours", report.Groups[0].Category);
            Assert.AreEqual(1, report.Failures);
        }

        [Test, Timeout(20000)]
        public void ALongBlockWithoutStacksIsReadOnce()
        {
            var log = string.Join("\n", Enumerable.Range(0, 20000).Select(line => $"asset {line} imported"));
            Assert.IsEmpty(ConsoleAudit.Analyze(log, ConsoleAudit.LoadRules()).Groups);
        }

        [Test]
        public void KnownNoiseCannotHideOurCodeAndAcceptanceNeedsReason()
        {
            var rules = ConsoleAudit.LoadRules();
            rules.noise = new[] { new ConsoleAudit.Pattern { pattern = "platform notice", reason = "Verified editor-only notice" } };
            var report = ConsoleAudit.Analyze("Warning: platform notice\nWarning: platform notice Assets/World.cs\nError: unexplained native failure\n", rules);
            Assert.AreEqual("knownNoise", report.Groups[0].Category);
            Assert.AreEqual("ours", report.Groups[1].Category);
            Assert.AreEqual("unknown", report.Groups[2].Category);
            var message = "Warning: Assets/Game.cs item 42";
            var accepted = new Dictionary<string, string> { [ConsoleAudit.WarningId(message, rules)] = "Preview fixture" };
            Assert.AreEqual(0, ConsoleAudit.Analyze(message, rules, accepted: accepted).Failures);
            accepted[ConsoleAudit.WarningId(message, rules)] = "";
            Assert.AreEqual(1, ConsoleAudit.Analyze(message, rules, accepted: accepted).Failures);
        }
    }
}
