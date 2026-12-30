using System;
using System.Collections.Generic;
using System.Linq;
using AltspaceVRKit.SceneColliders;
using BS;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.Following
{
    // Gives the scene's bots one graph that answers the page: where every player's head and every bot is, and which of the
    // lines the page asks about nothing stands in. It runs only when asked, and only the host's page asks.
    public static class Bots
    {
        // the words src/features/bots/eyes.ts shares; a test holds both sides to them
        public const string LookMessage = "bots:look";
        public const string Between = ";", Under = "|", Clear = "1";
        const string Blocked = "0";

        public const string BodiesVariable = "Bodies", WallsVariable = "Walls";
        const string AnswerVariable = "Answer", HolderName = "Bots";
        const string GraphPath = "Assets/Followers/BotGraph.asset";
        const string PlaceFormat = "F2";
        // what a player stands on or walks into: every solid layer but the one left for the bots' own bodies
        const int BodyLayer = ColliderRoles.BoundsLayer;
        const int DefaultWalls = 0b11111 | (0b11111111111111 << 6) & ~(1 << BodyLayer);
        // a bot must find a player as far off as the page tells it that it sees one; SIGHT_METRES in bots.ts
        public const float SightMetres = 25f;

        [MenuItem("Tools/AltspaceVR-Kit/Make selection bots")]
        static void BuildOnSelection()
        {
            if (Selection.gameObjects.Length == 0)
            {
                Debug.LogWarning("Bots: nothing is selected. Select the top object of each character, whose origin is at its feet, and run it again.");
                return;
            }
            var machine = Build(Selection.gameObjects);
            var bodies = Bodies(machine);
            Debug.Log($"Bots: {machine.name} now tells the page about {string.Join(", ", bodies.Select(body => body.name))}. Pass it to the page as wireBots' eyes, and bake a NavMesh for the ground they walk.", machine);
            foreach (var body in bodies.Where(StandsInSight(machine)))
                Debug.LogWarning($"Bots: {body.name} has a collider on a layer that counts as a wall, so other bots can't see it. Move its colliders to {LayerMask.LayerToName(BodyLayer)} or another layer outside {machine.name}'s {WallsVariable} variable.", body);
        }

        // bots made in an earlier run stay in the list
        public static ScriptMachine Build(IEnumerable<GameObject> characters)
        {
            var added = characters.ToList();
            foreach (var character in added) Followers.Build(character, SightMetres);
            var existing = GraphHolder.Carrying(GraphPath, added[0].scene);
            var bodies = (existing == null ? added : Bodies(existing).Concat(added)).Distinct().ToList();
            var twin = bodies.GroupBy(body => body.name).FirstOrDefault(named => named.Count() > 1);
            if (twin != null)
                throw new ArgumentException($"Bots: {twin.Count()} of them are named {twin.Key}, and the page tells bots apart by name. Give each a name of its own and run this again.");
            var holder = existing == null ? new GameObject(HolderName) : existing.gameObject;
            if (existing == null) Undo.RegisterCreatedObjectUndo(holder, "Make bots");
            GraphHolder.NeedStableId(holder);
            var machine = GraphHolder.Attach(GraphPath, Write, holder);
            var variables = GraphHolder.Need<Variables>(holder);
            variables.declarations.Set(BodiesVariable, bodies);
            GraphHolder.SetIfNew(variables, WallsVariable, DefaultWalls);
            variables.declarations.Set(AnswerVariable, "");
            GraphHolder.Changed(variables);
            return machine;
        }

        static List<GameObject> Bodies(ScriptMachine machine) =>
            machine.GetComponent<Variables>().declarations.Get<List<GameObject>>(BodiesVariable).Where(body => body != null).ToList();

        static Func<GameObject, bool> StandsInSight(ScriptMachine machine)
        {
            var walls = machine.GetComponent<Variables>().declarations.Get<int>(WallsVariable);
            return body => body.GetComponentsInChildren<Collider>(true).Any(collider => !collider.isTrigger && (walls & (1 << collider.gameObject.layer)) != 0);
        }

        public static FlowGraph Write(string seed)
        {
            var writer = new GraphWriter(seed);
            var asked = writer.Add(new OnJsReturnValue());
            asked.id.SetDefaultValue(LookMessage);
            var question = writer.Set(VariableKind.Flow, "question", Split(writer, writer.Call(typeof(string), "Replace", new[] { typeof(string), typeof(string) }, asked.result, "\"", "").result, Between));
            var number = writer.Set(VariableKind.Object, AnswerVariable, writer.Join(writer.Item(writer.Get(VariableKind.Flow, "question"), 0), Under));
            writer.Chain(asked.trigger, new[] { question, number });

            var lines = WriteLines(writer, number.assigned);
            var players = WritePlayers(writer, Say(writer, lines, Under));
            var bodies = WriteBodies(writer, Say(writer, players, Under));
            var tell = writer.Add(new SendPageMessage());
            writer.Feed(writer.Get(VariableKind.Object, AnswerVariable), tell.message);
            writer.Flow(bodies, tell.inputTrigger);
            return writer.graph;
        }

        static ValueOutput Split(GraphWriter writer, ValueOutput text, string by) =>
            writer.Call(typeof(string), "Split", new[] { typeof(string), typeof(StringSplitOptions) }, text, by, StringSplitOptions.None).result;

        static ControlOutput Say(GraphWriter writer, ControlOutput source, object text)
        {
            var longer = writer.Set(VariableKind.Object, AnswerVariable, writer.Join(writer.Get(VariableKind.Object, AnswerVariable), text));
            writer.Flow(source, longer.assign);
            return longer.assigned;
        }

        static ControlOutput WriteLines(GraphWriter writer, ControlOutput source)
        {
            var each = writer.Add(new For());
            each.firstIndex.SetDefaultValue(1);
            each.step.SetDefaultValue(1);
            writer.Feed(writer.Count(writer.Get(VariableKind.Flow, "question")), each.lastIndex);
            writer.Flow(source, each.enter);
            var ends = writer.Set(VariableKind.Flow, "ends", Split(writer, writer.Item(writer.Get(VariableKind.Flow, "question"), each.currentIndex), " "));
            writer.Flow(each.body, ends.assign);
            ValueOutput Metres(int word) => writer.Parse(writer.Item(writer.Get(VariableKind.Flow, "ends"), word));
            ValueOutput Point(int first) => writer.Call(typeof(Vector3), ".ctor", new[] { typeof(float), typeof(float), typeof(float) }, null, Metres(first), Metres(first + 1), Metres(first + 2)).result;
            var isBlocked = writer.When(ends.assigned, writer.Call(typeof(Physics), "Linecast", new[] { typeof(Vector3), typeof(Vector3), typeof(int), typeof(QueryTriggerInteraction) }, null,
                Point(0), Point(3), writer.Get(VariableKind.Object, WallsVariable), QueryTriggerInteraction.Ignore).result);
            Say(writer, isBlocked.ifTrue, Blocked);
            Say(writer, isBlocked.ifFalse, Clear);
            return each.exit;
        }

        static ValueOutput Placed(GraphWriter writer, ValueOutput position, ValueOutput name) =>
            writer.Join(writer.Join(writer.Call(typeof(Vector3), "ToString", new[] { typeof(string) }, position, PlaceFormat).result, " "), writer.Join(name, Between));

        static ControlOutput WritePlayers(GraphWriter writer, ControlOutput source)
        {
            var each = writer.Add(new ForEach());
            writer.Feed(writer.Add(new GetUsers()).info, each.collection);
            writer.Flow(source, each.enter);
            var uid = writer.Member(typeof(BSUser), "uid", each.currentItem);
            var head = writer.Add(new GetUserState());
            writer.Feed(uid, head.idOrName);
            Say(writer, each.body, Placed(writer, head.userPosition, uid));
            return each.exit;
        }

        static ControlOutput WriteBodies(GraphWriter writer, ControlOutput source)
        {
            var each = writer.Add(new ForEach());
            writer.Feed(writer.Get(VariableKind.Object, BodiesVariable), each.collection);
            writer.Flow(source, each.enter);
            // a Platform Filter can leave one out of a build
            var body = writer.WhenSet(each.body, each.currentItem);
            var place = writer.Member(typeof(Transform), "position", writer.Member(typeof(GameObject), "transform", each.currentItem));
            Say(writer, body.ifNotNull, Placed(writer, place, writer.Member(typeof(GameObject), "name", each.currentItem)));
            return each.exit;
        }
    }
}
