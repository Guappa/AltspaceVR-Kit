using System;
using BS.VisualScripting;
using Unity.VisualScripting;

namespace AltspaceVRKit
{
    // Units and connections with ids derived from the asset path, so rebuilding a graph rewrites it in place.
    internal sealed class GraphWriter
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

        // an If on the condition, reached from `source`
        public If When(ControlOutput source, ValueOutput condition)
        {
            var unit = Add(new If());
            Feed(condition, unit.condition);
            Flow(source, unit.enter);
            return unit;
        }

        public ValueOutput Same(ValueOutput number, object other)
        {
            var unit = Add(new Equal());
            Feed(number, unit.a);
            FeedOrSet(other, unit.b);
            return unit.comparison;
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

        // `owner` is another object whose variable it is
        public SetVariable Set(VariableKind kind, string name, ValueOutput value, ValueOutput owner = null)
        {
            var unit = Add(new SetVariable { kind = kind });
            unit.name.SetDefaultValue(name);
            Feed(value, unit.input);
            if (owner != null) Feed(owner, unit.@object);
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

        public ValueOutput Plus(ValueOutput value, object amount)
        {
            var unit = Add(new GenericSum { inputCount = 2 });
            Feed(value, unit.multiInputs[0]);
            FeedOrSet(amount, unit.multiInputs[1]);
            return unit.sum;
        }

        public ValueOutput Minus(ValueOutput value, ValueOutput amount)
        {
            var unit = Add(new GenericSubtract());
            Feed(value, unit.minuend);
            Feed(amount, unit.subtrahend);
            return unit.difference;
        }

        public ValueOutput Times(ValueOutput number, object factor)
        {
            var unit = Add(new ScalarMultiply());
            Feed(number, unit.a);
            FeedOrSet(factor, unit.b);
            return unit.product;
        }

        public ValueOutput Share(ValueOutput amount, float of)
        {
            var unit = Add(new ScalarDivide());
            Feed(amount, unit.dividend);
            unit.divisor.SetDefaultValue(of);
            return unit.quotient;
        }

        public ValueOutput Choose(ValueOutput condition, object yes, object no)
        {
            var unit = Add(new SelectUnit());
            Feed(condition, unit.condition);
            FeedOrSet(yes, unit.ifTrue);
            FeedOrSet(no, unit.ifFalse);
            return unit.selection;
        }

        // text joined to text, by the values or constants given
        public ValueOutput Join(object first, object second) =>
            Call(typeof(string), "Concat", new[] { typeof(string), typeof(string) }, null, first, second).result;

        public ValueOutput Both(ValueOutput first, ValueOutput second)
        {
            var unit = Add(new And());
            Feed(first, unit.a);
            Feed(second, unit.b);
            return unit.result;
        }

        public ValueOutput Either(ValueOutput first, ValueOutput second)
        {
            var unit = Add(new Or());
            Feed(first, unit.a);
            Feed(second, unit.b);
            return unit.result;
        }

        public ValueOutput Not(ValueOutput condition)
        {
            var unit = Add(new Negate());
            Feed(condition, unit.input);
            return unit.output;
        }

        public ValueOutput IsOver(ValueOutput number, object limit)
        {
            var unit = Add(new Greater());
            Feed(number, unit.a);
            FeedOrSet(limit, unit.b);
            return unit.comparison;
        }

        // `ifNotNull` runs only when a scene object left out by the creator is there
        public NullCheck WhenSet(ControlOutput source, ValueOutput value)
        {
            var unit = Add(new NullCheck());
            Feed(value, unit.input);
            Flow(source, unit.enter);
            return unit;
        }

        // numbers a run and remembers the number, so a run still waiting sees a newer one took its place
        public SetVariable Number(ControlOutput source, string counter)
        {
            var next = Set(VariableKind.Object, counter, Plus(Get(VariableKind.Object, counter), 1));
            var mine = Set(VariableKind.Flow, "mine", next.output);
            Chain(source, new[] { next, mine });
            return mine;
        }

        public ValueOutput IsLatest(string counter) => Same(Get(VariableKind.Object, counter), Get(VariableKind.Flow, "mine"));

        public AddListItem AddItem(ValueOutput list, ValueOutput item)
        {
            var unit = Add(new AddListItem());
            Feed(list, unit.listInput);
            Feed(item, unit.item);
            return unit;
        }
    }
}
