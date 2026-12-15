using System;
using System.IO;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.Environments
{
    // Builds the stock environment graph: the page sends a look's from and to values and the seconds left, the graph fades
    // fog, ambient, sun, global shader values, the sky and particles over them in a coroutine, then stops until the next.
    public static class EnvironmentGraph
    {
        // the page's look payload, as src/features/environments/look.ts writes it; a test holds both sides to it
        public const int PayloadFormat = 1;
        public const int HeaderTokens = 3;
        public const int ChannelTokens = 10;
        public const string Separator = ",";
        public const string LookMessage = "look";
        public const string EffectMessage = "effect";
        public enum Channel { FogColour, FogDensity, FogStart, FogEnd, AmbientColour, AmbientIntensity, SunColour, SunIntensity, SunRotation, ShaderFloat, ShaderColour, Sky, Particles }

        public const string SkiesVariable = "Skies";
        public const string ParticlesVariable = "Particles";
        public const string EffectsVariable = "Effects";
        const string LatestVariable = "latestLook";
        const string MenuRoot = "Tools/AltspaceVR-Kit/";

        public sealed class Settings
        {
            // the start of every Return ID the page sends: `<graphName>:look` and `<graphName>:effect`
            public string graphName = "environment";
            public string graphPath = "Assets/Environment/EnvironmentGraph.asset";
            // in the order the page's skies, particles and effects options name them
            public Material[] skies = new Material[0];
            public ParticleSystem[] particles = new ParticleSystem[0];
            public ParticleSystem[] effects = new ParticleSystem[0];
        }

        [MenuItem(MenuRoot + "Build environment graph on selection")]
        static void BuildOnSelection()
        {
            var holder = Selection.activeGameObject;
            if (holder == null)
            {
                Debug.LogWarning("Environment graph: nothing is selected. Select the scene object that should carry the graph (an empty one, always active) and run it again.");
                return;
            }
            Build(new Settings(), holder);
            Debug.Log($"Environment graph: built on {holder.name}. Fill its Skies, Particles and Effects object variables in the page's order.");
        }

        public static ScriptMachine Build(Settings settings, GameObject holder)
        {
            if (string.IsNullOrEmpty(settings.graphName) || settings.graphName.Contains(":"))
                throw new ArgumentException($"Graph name \"{settings.graphName}\" can't start a Return ID. Give a plain name without a colon, the same as the page's graph option.");
            var asset = AssetDatabase.LoadAssetAtPath<ScriptGraphAsset>(settings.graphPath);
            if (asset == null)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(settings.graphPath));
                asset = ScriptableObject.CreateInstance<ScriptGraphAsset>();
                AssetDatabase.CreateAsset(asset, settings.graphPath);
            }
            asset.graph = Write(settings.graphName, settings.graphPath);
            EditorUtility.SetDirty(asset);
            foreach (var existing in holder.GetComponents<ScriptMachine>())
                if (existing.nest.macro == asset) UnityEngine.Object.DestroyImmediate(existing);
            var machine = holder.AddComponent<ScriptMachine>();
            machine.nest.source = GraphSource.Macro;
            machine.nest.macro = asset;
            var variables = holder.GetComponent<Variables>() ?? holder.AddComponent<Variables>();
            Fill(variables, SkiesVariable, settings.skies);
            Fill(variables, ParticlesVariable, settings.particles);
            Fill(variables, EffectsVariable, settings.effects);
            EditorUtility.SetDirty(holder);
            return machine;
        }

        // a rebuild with no list given keeps what the creator filled in the Inspector
        static void Fill(Variables variables, string name, UnityEngine.Object[] items)
        {
            if (items.Length > 0 || !variables.declarations.IsDefined(name)) variables.declarations.Set(name, new AotList(items));
        }

        public static FlowGraph Write(string graphName, string seed)
        {
            var writer = new GraphWriter(seed);
            writer.graph.variables.Set(LatestVariable, 0);
            WriteLookFlow(writer, graphName + ":" + LookMessage);
            WriteEffectFlow(writer, graphName + ":" + EffectMessage);
            return writer.graph;
        }

        static void WriteLookFlow(GraphWriter writer, string returnId)
        {
            var heard = writer.Add(new OnJsReturnValue { coroutine = true });
            heard.id.SetDefaultValue(returnId);
            var text = writer.Call(typeof(string), "Replace", new[] { typeof(string), typeof(string) }, heard.result, "\"", "").result;
            var split = writer.Call(typeof(string), "Split", new[] { typeof(string), typeof(StringSplitOptions) }, text, Separator, StringSplitOptions.None).result;

            // each look takes the next number, so a fade still running sees it is stale and stops
            var bump = writer.Set(VariableKind.Graph, LatestVariable, writer.Plus(writer.Get(VariableKind.Graph, LatestVariable), 1));
            writer.Flow(heard.trigger, bump.assign);
            var steps = new[]
            {
                writer.Set(VariableKind.Flow, "mine", bump.output),
                writer.Set(VariableKind.Flow, "tokens", split),
            };
            writer.Chain(bump.assigned, steps);
            var tokens = writer.Get(VariableKind.Flow, "tokens");

            var known = writer.Add(new Equal());
            writer.Feed(writer.Parse(writer.Item(tokens, 0)), known.a);
            known.b.SetDefaultValue((float)PayloadFormat);
            var formatKnown = writer.Add(new If());
            writer.Feed(known.comparison, formatKnown.condition);
            writer.Flow(steps[steps.Length - 1].assigned, formatKnown.enter);
            var warn = writer.Call(typeof(Debug), "LogWarning", new[] { typeof(object) }, null,
                $"Environment graph: the page sent a look in another format than {PayloadFormat}, so it is not shown. Rebuild this graph with the kit's Unity tools at the tag the page pins.");
            writer.Flow(formatKnown.ifFalse, warn.enter);

            var lists = new[] { "kinds", "names", "froms", "tos" };
            var setup = new[]
            {
                writer.Set(VariableKind.Flow, "seconds", writer.Call(typeof(Mathf), "Max", new[] { typeof(float), typeof(float) }, null, writer.Parse(writer.Item(tokens, 1)), 0.001f).result),
                writer.Set(VariableKind.Flow, "stepAt", writer.Parse(writer.Item(tokens, 2))),
                writer.Set(VariableKind.Flow, "start", writer.Member(typeof(Time), "time")),
                writer.Set(VariableKind.Flow, lists[0], writer.Add(new CreateList { inputCount = 0 }).list),
                writer.Set(VariableKind.Flow, lists[1], writer.Add(new CreateList { inputCount = 0 }).list),
                writer.Set(VariableKind.Flow, lists[2], writer.Add(new CreateList { inputCount = 0 }).list),
                writer.Set(VariableKind.Flow, lists[3], writer.Add(new CreateList { inputCount = 0 }).list),
            };
            writer.Chain(formatKnown.ifTrue, setup);

            var parse = writer.Add(new For());
            parse.firstIndex.SetDefaultValue(HeaderTokens);
            parse.step.SetDefaultValue(ChannelTokens);
            writer.Feed(writer.Count(tokens), parse.lastIndex);
            writer.Flow(setup[setup.Length - 1].assigned, parse.enter);
            var at = parse.currentIndex;
            Func<int, ValueOutput> token = offset => writer.Item(tokens, writer.Plus(at, offset));
            Func<int, ValueOutput> colour = offset => writer.Call(typeof(Color), ".ctor", new[] { typeof(float), typeof(float), typeof(float), typeof(float) }, null,
                writer.Parse(token(offset)), writer.Parse(token(offset + 1)), writer.Parse(token(offset + 2)), writer.Parse(token(offset + 3))).result;
            var adds = new[]
            {
                writer.AddItem(writer.Get(VariableKind.Flow, lists[0]), writer.Call(typeof(int), "Parse", new[] { typeof(string) }, null, token(0)).result),
                writer.AddItem(writer.Get(VariableKind.Flow, lists[1]), token(1)),
                writer.AddItem(writer.Get(VariableKind.Flow, lists[2]), colour(2)),
                writer.AddItem(writer.Get(VariableKind.Flow, lists[3]), colour(6)),
            };
            writer.Flow(parse.body, adds[0].enter);
            for (var index = 1; index < adds.Length; index++) writer.Flow(adds[index - 1].exit, adds[index].enter);

            var running = writer.Set(VariableKind.Flow, "running", writer.Constant(true));
            writer.Flow(parse.exit, running.assign);
            var fade = writer.Add(new While());
            writer.Feed(writer.Get(VariableKind.Flow, "running"), fade.condition);
            writer.Flow(running.assigned, fade.enter);

            var latest = writer.Add(new Equal());
            writer.Feed(writer.Get(VariableKind.Graph, LatestVariable), latest.a);
            writer.Feed(writer.Get(VariableKind.Flow, "mine"), latest.b);
            var stillLatest = writer.Add(new If());
            writer.Feed(latest.comparison, stillLatest.condition);
            writer.Flow(fade.body, stillLatest.enter);
            writer.Flow(stillLatest.ifFalse, writer.Set(VariableKind.Flow, "running", writer.Constant(false)).assign);

            var elapsed = writer.Add(new ScalarSubtract());
            writer.Feed(writer.Member(typeof(Time), "time"), elapsed.minuend);
            writer.Feed(writer.Get(VariableKind.Flow, "start"), elapsed.subtrahend);
            var share = writer.Add(new ScalarDivide());
            writer.Feed(elapsed.difference, share.dividend);
            writer.Feed(writer.Get(VariableKind.Flow, "seconds"), share.divisor);
            var progress = writer.Set(VariableKind.Flow, "progress", writer.Call(typeof(Mathf), "Clamp01", new[] { typeof(float) }, null, share.quotient).result);
            writer.Flow(stillLatest.ifTrue, progress.assign);

            var channels = writer.Add(new For());
            channels.firstIndex.SetDefaultValue(0);
            channels.step.SetDefaultValue(1);
            writer.Feed(writer.Count(writer.Get(VariableKind.Flow, lists[0])), channels.lastIndex);
            writer.Flow(progress.assigned, channels.enter);
            WriteChannel(writer, channels.body, channels.currentIndex);

            var arrived = writer.Add(new GreaterOrEqual());
            writer.Feed(writer.Get(VariableKind.Flow, "progress"), arrived.a);
            arrived.b.SetDefaultValue(1f);
            var done = writer.Add(new If());
            writer.Feed(arrived.comparison, done.condition);
            writer.Flow(channels.exit, done.enter);
            writer.Flow(done.ifTrue, writer.Set(VariableKind.Flow, "running", writer.Constant(false)).assign);
            writer.Flow(done.ifFalse, writer.Add(new WaitForNextFrameUnit()).enter);
        }

        // one channel at the flow's progress: blended values for fog, ambient, sun and shader values, a midpoint switch for skies and particles
        static void WriteChannel(GraphWriter writer, ControlOutput body, ValueOutput index)
        {
            var from = writer.Item(writer.Get(VariableKind.Flow, "froms"), index);
            var to = writer.Item(writer.Get(VariableKind.Flow, "tos"), index);
            var progress = writer.Get(VariableKind.Flow, "progress");
            var blended = writer.Call(typeof(Color), "Lerp", new[] { typeof(Color), typeof(Color), typeof(float) }, null, from, to, progress).result;
            var past = writer.Add(new GreaterOrEqual());
            writer.Feed(progress, past.a);
            writer.Feed(writer.Get(VariableKind.Flow, "stepAt"), past.b);
            var stepped = writer.Add(new SelectUnit());
            writer.Feed(past.comparison, stepped.condition);
            writer.Feed(to, stepped.ifTrue);
            writer.Feed(from, stepped.ifFalse);
            Func<ValueOutput, string, ValueOutput> part = (colour, component) => writer.Member(typeof(Color), component, colour);
            var amount = part(blended, "r");

            var switchUnit = new SwitchOnInteger();
            foreach (Channel channel in Enum.GetValues(typeof(Channel))) switchUnit.options.Add((int)channel);
            var kinds = writer.Add(switchUnit);
            writer.Feed(writer.Item(writer.Get(VariableKind.Flow, "kinds"), index), kinds.selector);
            writer.Flow(body, kinds.enter);
            ControlOutput branch(Channel channel) => kinds.branches[(int)channel].Value;

            writer.Flow(branch(Channel.FogColour), writer.SetMember(typeof(RenderSettings), "fogColor", null, blended).assign);
            writer.Flow(branch(Channel.FogDensity), writer.SetMember(typeof(RenderSettings), "fogDensity", null, amount).assign);
            writer.Flow(branch(Channel.FogStart), writer.SetMember(typeof(RenderSettings), "fogStartDistance", null, amount).assign);
            writer.Flow(branch(Channel.FogEnd), writer.SetMember(typeof(RenderSettings), "fogEndDistance", null, amount).assign);
            writer.Flow(branch(Channel.AmbientColour), writer.SetMember(typeof(RenderSettings), "ambientLight", null, blended).assign);
            writer.Flow(branch(Channel.AmbientIntensity), writer.SetMember(typeof(RenderSettings), "ambientIntensity", null, amount).assign);

            var sun = writer.Member(typeof(RenderSettings), "sun");
            writer.Flow(branch(Channel.SunColour), writer.SetMember(typeof(Light), "color", sun, blended).assign);
            writer.Flow(branch(Channel.SunIntensity), writer.SetMember(typeof(Light), "intensity", sun, amount).assign);
            var turned = writer.Call(typeof(Quaternion), "Euler", new[] { typeof(float), typeof(float), typeof(float) }, null, amount, part(blended, "g"), part(blended, "b")).result;
            writer.Flow(branch(Channel.SunRotation), writer.SetMember(typeof(Transform), "rotation", writer.Member(typeof(Component), "transform", sun), turned).assign);

            var property = writer.Item(writer.Get(VariableKind.Flow, "names"), index);
            writer.Flow(branch(Channel.ShaderFloat), writer.Call(typeof(Shader), "SetGlobalFloat", new[] { typeof(string), typeof(float) }, null, property, amount).enter);
            writer.Flow(branch(Channel.ShaderColour), writer.Call(typeof(Shader), "SetGlobalColor", new[] { typeof(string), typeof(Color) }, null, property, blended).enter);

            Func<string, ValueOutput> listed = variable => writer.Item(writer.Get(VariableKind.Object, variable),
                writer.Call(typeof(Mathf), "RoundToInt", new[] { typeof(float) }, null, part(stepped.selection, "r")).result);
            writer.Flow(branch(Channel.Sky), writer.SetMember(typeof(RenderSettings), "skybox", null, listed(SkiesVariable)).assign);

            var system = listed(ParticlesVariable);
            var wanted = writer.Add(new Greater());
            writer.Feed(part(stepped.selection, "g"), wanted.a);
            wanted.b.SetDefaultValue(0.5f);
            var differs = writer.Add(new NotEqual { numeric = false });
            writer.Feed(wanted.comparison, differs.a);
            writer.Feed(writer.Member(typeof(ParticleSystem), "isPlaying", system), differs.b);
            var change = writer.Add(new If());
            writer.Feed(differs.comparison, change.condition);
            writer.Flow(branch(Channel.Particles), change.enter);
            var start = writer.Add(new If());
            writer.Feed(wanted.comparison, start.condition);
            writer.Flow(change.ifTrue, start.enter);
            writer.Flow(start.ifTrue, writer.Call(typeof(ParticleSystem), "Play", Type.EmptyTypes, system).enter);
            writer.Flow(start.ifFalse, writer.Call(typeof(ParticleSystem), "Stop", Type.EmptyTypes, system).enter);
        }

        static void WriteEffectFlow(GraphWriter writer, string returnId)
        {
            var heard = writer.Add(new OnJsReturnValue());
            heard.id.SetDefaultValue(returnId);
            var text = writer.Call(typeof(string), "Replace", new[] { typeof(string), typeof(string) }, heard.result, "\"", "").result;
            var index = writer.Call(typeof(int), "Parse", new[] { typeof(string) }, null, text).result;
            var effect = writer.Item(writer.Get(VariableKind.Object, EffectsVariable), index);
            writer.Flow(heard.trigger, writer.Call(typeof(ParticleSystem), "Play", Type.EmptyTypes, effect).enter);
        }

        // Units and connections with ids derived from the asset path, so rebuilding a graph rewrites it in place.
        sealed class GraphWriter
        {
            public readonly FlowGraph graph = new FlowGraph();
            readonly string seed;
            int made;

            public GraphWriter(string seed) => this.seed = seed;

            Guid NextId()
            {
                using (var digest = System.Security.Cryptography.MD5.Create())
                    return new Guid(digest.ComputeHash(System.Text.Encoding.UTF8.GetBytes($"{seed}:{made++}")));
            }

            public T Add<T>(T unit) where T : Unit
            {
                unit.guid = NextId();
                graph.units.Add(unit);
                return unit;
            }

            public void Flow(ControlOutput source, ControlInput destination) =>
                graph.controlConnections.Add(new ControlConnection(source, destination) { guid = NextId() });

            public void Feed(ValueOutput source, ValueInput destination) =>
                graph.valueConnections.Add(new ValueConnection(source, destination) { guid = NextId() });

            void FeedOrSet(object value, ValueInput destination)
            {
                if (value is ValueOutput output) Feed(output, destination);
                // a port of a type with no inline value (object, for one) takes its constant from a literal
                else if (!ValueInput.SupportsDefaultValue(destination.type)) Feed(Constant(value), destination);
                else destination.SetDefaultValue(value);
            }

            public void Chain(ControlOutput first, SetVariable[] steps)
            {
                Flow(first, steps[0].assign);
                for (var index = 1; index < steps.Length; index++) Flow(steps[index - 1].assigned, steps[index].assign);
            }

            public ValueOutput Constant(object value) => Add(new Literal(value.GetType(), value)).output;

            public ValueOutput Get(VariableKind kind, string name)
            {
                var unit = Add(new GetVariable { kind = kind });
                unit.name.SetDefaultValue(name);
                return unit.value;
            }

            public SetVariable Set(VariableKind kind, string name, ValueOutput value)
            {
                var unit = Add(new SetVariable { kind = kind });
                unit.name.SetDefaultValue(name);
                Feed(value, unit.input);
                return unit;
            }

            public InvokeMember Call(Type type, string name, Type[] parameters, object target, params object[] arguments)
            {
                var unit = Add(new InvokeMember(new Member(type, name, parameters)));
                if (target != null) FeedOrSet(target, unit.target);
                for (var index = 0; index < arguments.Length; index++) FeedOrSet(arguments[index], unit.inputParameters[index]);
                return unit;
            }

            public ValueOutput Member(Type type, string name, ValueOutput target = null)
            {
                var unit = Add(new GetMember(new Member(type, name)));
                if (target != null) Feed(target, unit.target);
                return unit.value;
            }

            public SetMember SetMember(Type type, string name, ValueOutput target, ValueOutput value)
            {
                var unit = Add(new SetMember(new Member(type, name)));
                if (target != null) Feed(target, unit.target);
                Feed(value, unit.input);
                return unit;
            }

            public ValueOutput Parse(ValueOutput text)
            {
                var unit = Add(new ParseStringInvariant());
                Feed(text, unit.stringInput);
                return unit.floatOutput;
            }

            public ValueOutput Item(ValueOutput list, object index)
            {
                var unit = Add(new GetListItem());
                Feed(list, unit.list);
                FeedOrSet(index, unit.index);
                return unit.item;
            }

            public ValueOutput Count(ValueOutput collection)
            {
                var unit = Add(new CountItems());
                Feed(collection, unit.collection);
                return unit.count;
            }

            public ValueOutput Plus(ValueOutput value, int amount)
            {
                var unit = Add(new GenericSum { inputCount = 2 });
                Feed(value, unit.multiInputs[0]);
                Feed(Constant(amount), unit.multiInputs[1]);
                return unit.sum;
            }

            public AddListItem AddItem(ValueOutput list, ValueOutput item)
            {
                var unit = Add(new AddListItem());
                Feed(list, unit.listInput);
                Feed(item, unit.item);
                return unit;
            }
        }
    }
}
