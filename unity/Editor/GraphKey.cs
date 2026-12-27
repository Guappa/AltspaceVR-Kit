using System;
using BS.VisualScripting;
using Unity.VisualScripting;

namespace AltspaceVRKit
{
    // The space-state key an object listens under, and what a graph hears there.
    internal static class GraphKey
    {
        // how long after a delete the value that replaces it may take
        const float ReplacedWithinSeconds = 0.15f;

        // one left empty in the Inspector is filled as the object appears, from what tells its copies apart
        public static void Settle(GraphWriter writer, ControlOutput source, string variable, ValueOutput own, ControlInput then)
        {
            var isEmpty = writer.When(source, writer.Call(typeof(string), "IsNullOrEmpty", new[] { typeof(string) }, null, writer.Get(VariableKind.Object, variable)).result);
            var set = writer.Set(VariableKind.Object, variable, own);
            writer.Flow(isEmpty.ifTrue, set.assign);
            writer.Flow(set.assigned, then);
            writer.Flow(isEmpty.ifFalse, then);
        }

        // the text now under the key, empty once it is deleted. A write over a value arrives as a delete and then the new
        // value, so a delete counts only when nothing has taken its place
        public static void Hear(GraphWriter writer, ValueOutput key, Func<ValueOutput, ControlInput> then)
        {
            var changed = writer.Add(new OnSpaceStateValueChanged { coroutine = true });
            writer.Feed(key, changed.path);
            var isDeleted = writer.When(changed.trigger, changed.deleted);
            var wait = writer.Add(new WaitForSecondsUnit());
            wait.seconds.SetDefaultValue(ReplacedWithinSeconds);
            writer.Flow(isDeleted.ifTrue, wait.enter);
            var now = writer.Add(new GetSpaceStateValue());
            writer.Feed(key, now.path);
            var isReplaced = writer.When(wait.exit, now.exists);
            var heard = then(writer.Get(VariableKind.Flow, "heard"));
            void Say(ControlOutput source, ValueOutput text)
            {
                var said = writer.Set(VariableKind.Flow, "heard", text);
                writer.Flow(source, said.assign);
                writer.Flow(said.assigned, heard);
            }
            Say(isDeleted.ifFalse, writer.Join("", changed.value));
            Say(isReplaced.ifFalse, writer.Constant(""));
        }
    }
}
