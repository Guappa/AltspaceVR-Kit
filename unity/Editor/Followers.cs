using System;
using BS;
using BS.VisualScripting;
using Unity.VisualScripting;
using UnityEditor;
using UnityEngine;
using UnityEngine.AI;

namespace AltspaceVRKit.Following
{
    // Gives a character a graph that walks it to a player or a place along the NavMesh. Its order is text in space state;
    // the player who owns the synced object walks it, everyone else sees it move, and it rests while it has no order.
    public static class Followers
    {
        // the words src/features/followers.ts shares; a test holds both sides to them
        public const string KeyStart = "followers.";
        public const string OnlyOrder = "only ", ExceptOrder = "except ", PlaceOrder = "place ", SpotOrder = "spot ", StandOrder = "stand ";
        public const string ReachedMessage = "reached:", UnderOrder = "|";

        public const string KeyVariable = "Key", SightVariable = "Sight", ReachVariable = "Reach", PlacesVariable = "Places";
        const string OrderVariable = "Order", ReachedVariable = "Reached", RunVariable = "Run", AgentVariable = "Agent", SyncVariable = "Sync";
        const string NearestVariable = "Nearest", ChosenVariable = "Chosen", SpotVariable = "Spot";
        const string GraphPath = "Assets/Followers/FollowerGraph.asset";
        // metres: a player counts as reached from the edge of their body, so this holds at arm's length
        const float DefaultReach = 1.2f, DefaultSight = 10f;
        // how much of the reach the agent leaves between itself and its target, so it stops within it
        const float StopsAt = 0.7f;
        // a target at the edge of the reach isn't reached again until it has gone this much further
        const float LeavesAt = 1.5f;
        const float LookSeconds = 0.3f;
        // another player's copy only asks whether the character has become its own to walk
        const float WatchSeconds = 1f;
        // the layers players click, open menus on and pick things up from hold no player's body
        const int BodyLayers = ~((1 << 5) | (1 << 20) | (1 << 22));

        [MenuItem("Tools/AltspaceVR-Kit/Make selection a follower")]
        static void BuildOnSelection()
        {
            if (Selection.activeGameObject == null)
            {
                Debug.LogWarning("Follower: nothing is selected. Select the character's top object, whose origin is at its feet, and run it again.");
                return;
            }
            var follower = Selection.activeGameObject;
            Build(follower);
            Debug.Log($"Follower: {follower.name} listens under {KeyStart}{follower.name}. Set its speed on the Nav Mesh Agent and how far it looks in the {SightVariable} variable, and bake a NavMesh for the ground it walks.", follower);
        }

        public static ScriptMachine Build(GameObject follower, float sight = DefaultSight)
        {
            Undo.RegisterFullObjectHierarchyUndo(follower, "Make follower");
            GraphHolder.NeedStableId(follower);
            var body = GraphHolder.Need<Rigidbody>(follower);
            body.isKinematic = true;
            var agent = GraphHolder.Need<NavMeshAgent>(follower);
            // only the owner's copy walks; anywhere else the agent would pull against the synced place
            agent.enabled = false;
            var sync = GraphHolder.Need<BSSyncedObject>(follower);
            SetSync(sync);
            var machine = GraphHolder.Attach(GraphPath, Write, follower);
            var variables = GraphHolder.Need<Variables>(follower);
            // left empty, it is made from the object's name, so a copy Unity renames takes orders of its own
            GraphHolder.SetIfNew(variables, KeyVariable, "");
            GraphHolder.SetIfNew(variables, SightVariable, sight);
            GraphHolder.SetIfNew(variables, ReachVariable, DefaultReach);
            GraphHolder.SetIfNew(variables, PlacesVariable, new AotList());
            variables.declarations.Set(AgentVariable, agent);
            variables.declarations.Set(SyncVariable, sync);
            foreach (var text in new[] { OrderVariable, ReachedVariable, ChosenVariable }) variables.declarations.Set(text, "");
            variables.declarations.Set(NearestVariable, 0f);
            variables.declarations.Set(RunVariable, 0);
            variables.declarations.Set(SpotVariable, Vector3.zero);
            GraphHolder.Changed(variables);
            return machine;
        }

        // the component's own setters tell the running app, which isn't there yet
        static void SetSync(BSSyncedObject sync)
        {
            var saved = new SerializedObject(sync);
            foreach (var on in new[] { "syncPosition", "syncRotation", "kinematicIfNotOwned" }) saved.FindProperty(on).boolValue = true;
            foreach (var off in new[] { "takeOwnershipOnCollision", "takeOwnershipOnProximity", "takeOwnershipOnGrab" }) saved.FindProperty(off).boolValue = false;
            saved.ApplyModifiedProperties();
        }

        public static FlowGraph Write(string seed)
        {
            var writer = new GraphWriter(seed);
            var key = writer.Get(VariableKind.Object, KeyVariable);

            var enabled = writer.Add(new OnEnable { coroutine = true });
            var state = writer.Add(new GetSpaceStateValue());
            writer.Feed(key, state.path);
            var stands = writer.Set(VariableKind.Object, OrderVariable, writer.Join("", state.value));
            GraphKey.Settle(writer, enabled.trigger, KeyVariable, writer.Join(KeyStart, writer.Member(typeof(Transform), "name")), stands.assign);
            var walk = WriteWalk(writer);
            writer.Flow(stands.assigned, walk);
            GraphKey.Hear(writer, key, heard =>
            {
                var isKnown = writer.Add(new If());
                writer.Feed(writer.Same(Order(writer), heard), isKnown.condition);
                var order = writer.Set(VariableKind.Object, OrderVariable, heard);
                writer.Flow(isKnown.ifFalse, order.assign);
                writer.Flow(order.assigned, walk);
                return isKnown.enter;
            });
            return writer.graph;
        }

        static ValueOutput Order(GraphWriter writer) => writer.Get(VariableKind.Object, OrderVariable);

        static ValueOutput Tests(GraphWriter writer, string test, ValueOutput text, object other) =>
            writer.Call(typeof(string), test, new[] { typeof(string) }, text, other).result;

        static SetMember Walks(GraphWriter writer, bool walks) =>
            writer.SetMember(typeof(NavMeshAgent), "enabled", writer.Get(VariableKind.Object, AgentVariable), writer.Constant(walks));

        static ControlInput WriteWalk(GraphWriter writer)
        {
            var afresh = writer.Set(VariableKind.Object, ReachedVariable, writer.Constant(""));
            var walking = writer.Add(new While());
            writer.Flow(writer.Number(afresh.assigned, RunVariable).assigned, walking.enter);
            var hasOrder = writer.Not(writer.Call(typeof(string), "IsNullOrEmpty", new[] { typeof(string) }, null, Order(writer)).result);
            writer.Feed(writer.Both(writer.IsLatest(RunVariable), hasOrder), walking.condition);
            // a newer run carries on with the agent as it is
            writer.Flow(writer.When(walking.exit, writer.IsLatest(RunVariable)).ifTrue, Walks(writer, false).assign);

            var isMine = writer.When(walking.body, writer.Call(typeof(BSSyncedObject), "_DoIOwn", new Type[0], writer.Get(VariableKind.Object, SyncVariable)).result);
            var watches = Walks(writer, false);
            var unknown = writer.Set(VariableKind.Object, ReachedVariable, writer.Constant(""));
            writer.Flow(isMine.ifFalse, unknown.assign);
            writer.Flow(unknown.assigned, watches.assign);
            Wait(writer, watches.assigned, WatchSeconds);
            var walks = Walks(writer, true);
            writer.Flow(isMine.ifTrue, walks.assign);

            var isPlace = writer.When(walks.assigned, Tests(writer, "StartsWith", Order(writer), PlaceOrder));
            var step = WriteStep(writer);
            WritePlace(writer, isPlace.ifTrue, step);
            var isStand = writer.When(isPlace.ifFalse, Tests(writer, "StartsWith", Order(writer), StandOrder));
            WritePoint(writer, isStand.ifTrue, step, true);
            var isSpot = writer.When(isStand.ifFalse, Tests(writer, "StartsWith", Order(writer), SpotOrder));
            WritePoint(writer, isSpot.ifTrue, step, false);
            WriteLook(writer, isSpot.ifFalse, step);
            return afresh.assign;
        }

        static void Wait(GraphWriter writer, ControlOutput source, float seconds)
        {
            var wait = writer.Add(new WaitForSecondsUnit());
            wait.seconds.SetDefaultValue(seconds);
            writer.Flow(source, wait.enter);
        }

        // where it looks from: a player's body starts well above the floor its own origin stands on
        static ValueOutput Eyes(GraphWriter writer) => writer.Plus(writer.Member(typeof(Transform), "position"), Vector3.up);

        static ValueOutput Apart(GraphWriter writer, ValueOutput from, ValueOutput to) =>
            writer.Call(typeof(Vector3), "Distance", new[] { typeof(Vector3), typeof(Vector3) }, null, from, to).result;

        static void WritePlace(GraphWriter writer, ControlOutput source, ControlInput step)
        {
            var number = writer.Set(VariableKind.Flow, "place", writer.Parse(writer.Call(typeof(string), "Replace", new[] { typeof(string), typeof(string) }, Order(writer), PlaceOrder, "").result));
            writer.Flow(source, number.assign);
            var places = writer.Get(VariableKind.Object, PlacesVariable);
            var isMissing = writer.When(number.assigned, writer.IsOver(writer.Plus(writer.Get(VariableKind.Flow, "place"), 1), writer.Count(places)));
            var warn = writer.Call(typeof(Debug), "LogWarning", new[] { typeof(object) }, null,
                writer.Join("Follower: it has no such place, so it stays where it is. Fill its Places variable, counted from 0. Its order: ", Order(writer)));
            var rest = writer.Set(VariableKind.Object, OrderVariable, writer.Constant(""));
            writer.Flow(isMissing.ifTrue, warn.enter);
            writer.Flow(warn.exit, rest.assign);
            var spot = writer.Set(VariableKind.Object, SpotVariable, writer.Member(typeof(Transform), "position", writer.Member(typeof(GameObject), "transform", writer.Item(places, writer.Get(VariableKind.Flow, "place")))));
            writer.Flow(isMissing.ifFalse, spot.assign);
            writer.Flow(spot.assigned, WriteAim(writer, step));
        }

        // the order itself is what it goes to, as far off as its spot
        static ControlInput WriteAim(GraphWriter writer, ControlInput step)
        {
            var nearest = writer.Set(VariableKind.Object, NearestVariable, Apart(writer, writer.Member(typeof(Transform), "position"), writer.Get(VariableKind.Object, SpotVariable)));
            var chosen = writer.Set(VariableKind.Object, ChosenVariable, Order(writer));
            writer.Flow(nearest.assigned, chosen.assign);
            writer.Flow(chosen.assigned, step);
            return nearest.assign;
        }

        // a point the order itself holds, walked to or stood at once
        static void WritePoint(GraphWriter writer, ControlOutput source, ControlInput step, bool isAtOnce)
        {
            var words = writer.Set(VariableKind.Flow, "words", writer.Call(typeof(string), "Split", new[] { typeof(string), typeof(StringSplitOptions) }, Order(writer), " ", StringSplitOptions.None).result);
            ValueOutput Metres(int word) => writer.Parse(writer.Item(writer.Get(VariableKind.Flow, "words"), word));
            var point = writer.Call(typeof(Vector3), ".ctor", new[] { typeof(float), typeof(float), typeof(float) }, null, Metres(1), Metres(2), Metres(3)).result;
            var spot = writer.Set(VariableKind.Object, SpotVariable, point);
            writer.Chain(source, new[] { words, spot });
            var aim = WriteAim(writer, step);
            if (!isAtOnce)
            {
                writer.Flow(spot.assigned, aim);
                return;
            }
            var isThere = writer.When(spot.assigned, writer.Same(writer.Get(VariableKind.Object, ReachedVariable), Order(writer)));
            writer.Flow(isThere.ifTrue, aim);
            var warp = writer.Call(typeof(NavMeshAgent), "Warp", new[] { typeof(Vector3) }, writer.Get(VariableKind.Object, AgentVariable), writer.Get(VariableKind.Object, SpotVariable));
            writer.Flow(isThere.ifFalse, warp.enter);
            writer.Flow(warp.exit, aim);
        }

        // the nearest player in sight whom the order allows
        static void WriteLook(GraphWriter writer, ControlOutput source, ControlInput step)
        {
            var unseen = writer.Set(VariableKind.Object, ChosenVariable, writer.Constant(""));
            var sight = writer.Get(VariableKind.Object, SightVariable);
            var furthest = writer.Set(VariableKind.Object, NearestVariable, sight);
            writer.Chain(source, new[] { furthest, unseen });
            var bodies = writer.Add(new ForEach());
            writer.Feed(writer.Call(typeof(Physics), "OverlapSphere", new[] { typeof(Vector3), typeof(float), typeof(int), typeof(QueryTriggerInteraction) }, null, Eyes(writer), sight, BodyLayers, QueryTriggerInteraction.Collide).result, bodies.collection);
            writer.Flow(unseen.assigned, bodies.enter);
            writer.Flow(bodies.exit, step);

            var player = writer.Add(new UserFromCollider());
            writer.Feed(bodies.currentItem, player.collider);
            var isPlayer = writer.When(bodies.body, player.isUser);
            var who = writer.Set(VariableKind.Flow, "who", writer.Member(typeof(BSUser), "uid", player.userInfo));
            writer.Flow(isPlayer.ifTrue, who.assign);
            var uid = writer.Get(VariableKind.Flow, "who");
            var isAllowed = writer.When(who.assigned, writer.Same(Tests(writer, "StartsWith", Order(writer), OnlyOrder), Tests(writer, "Contains", Order(writer), uid)));
            var eyes = Eyes(writer);
            var distance = writer.Set(VariableKind.Flow, "distance", Apart(writer, eyes, writer.Call(typeof(Collider), "ClosestPoint", new[] { typeof(Vector3) }, bodies.currentItem, eyes).result));
            writer.Flow(isAllowed.ifTrue, distance.assign);
            var apart = writer.Get(VariableKind.Flow, "distance");
            var isNearer = writer.When(distance.assigned, writer.IsOver(writer.Get(VariableKind.Object, NearestVariable), apart));
            var centre = writer.Member(typeof(Bounds), "center", writer.Member(typeof(Collider), "bounds", bodies.currentItem));
            writer.Chain(isNearer.ifTrue, new[]
            {
                writer.Set(VariableKind.Object, NearestVariable, apart),
                writer.Set(VariableKind.Object, ChosenVariable, uid),
                writer.Set(VariableKind.Object, SpotVariable, writer.Plus(centre, Vector3.down)),
            });
        }

        // walks on towards the spot, and says once when it gets there
        static ControlInput WriteStep(GraphWriter writer)
        {
            var chosen = writer.Get(VariableKind.Object, ChosenVariable);
            var isNobody = writer.Add(new If());
            writer.Feed(writer.Call(typeof(string), "IsNullOrEmpty", new[] { typeof(string) }, null, chosen).result, isNobody.condition);
            var agent = writer.Get(VariableKind.Object, AgentVariable);
            var isOnGround = writer.When(isNobody.ifFalse, writer.Member(typeof(NavMeshAgent), "isOnNavMesh", agent));
            var stops = writer.SetMember(typeof(NavMeshAgent), "stoppingDistance", agent, Reaches(writer, StopsAt));
            var walk = writer.Call(typeof(NavMeshAgent), "SetDestination", new[] { typeof(Vector3) }, agent, writer.Get(VariableKind.Object, SpotVariable));
            writer.Flow(isOnGround.ifTrue, stops.assign);
            writer.Flow(stops.assigned, walk.enter);

            var nearest = writer.Get(VariableKind.Object, NearestVariable);
            var isOff = writer.When(walk.exit, writer.IsOver(nearest, writer.Get(VariableKind.Object, ReachVariable)));
            var isGone = writer.When(isOff.ifTrue, writer.IsOver(nearest, Reaches(writer, LeavesAt)));
            var forget = writer.Set(VariableKind.Object, ReachedVariable, writer.Constant(""));
            writer.Flow(isNobody.ifTrue, forget.assign);
            writer.Flow(isGone.ifTrue, forget.assign);
            var isKnown = writer.When(isOff.ifFalse, writer.Same(writer.Get(VariableKind.Object, ReachedVariable), chosen));
            var reached = writer.Set(VariableKind.Object, ReachedVariable, chosen);
            writer.Flow(isKnown.ifFalse, reached.assign);
            var tell = writer.Add(new SendPageMessage());
            writer.Feed(writer.Join(writer.Join(ReachedMessage, chosen), writer.Join(UnderOrder, Order(writer))), tell.message);
            writer.Flow(reached.assigned, tell.inputTrigger);

            var wait = writer.Add(new WaitForSecondsUnit());
            wait.seconds.SetDefaultValue(LookSeconds);
            foreach (var end in new[] { isOnGround.ifFalse, forget.assigned, isGone.ifFalse, isKnown.ifTrue, tell.outputTrigger }) writer.Flow(end, wait.enter);
            return isNobody.enter;
        }

        static ValueOutput Reaches(GraphWriter writer, float share)
        {
            var product = writer.Add(new ScalarMultiply());
            writer.Feed(writer.Get(VariableKind.Object, ReachVariable), product.a);
            product.b.SetDefaultValue(share);
            return product.product;
        }
    }
}
