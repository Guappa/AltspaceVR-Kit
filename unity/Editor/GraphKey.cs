using BS;
using Unity.VisualScripting;

namespace AltspaceVRKit
{
    // The space-state key an object listens under. One left empty in the Inspector is made from the object's own id when it
    // appears, which the SDK keeps apart for every copy.
    internal static class GraphKey
    {
        public static void Settle(GraphWriter writer, ControlOutput source, string variable, string start, ControlInput then)
        {
            var isEmpty = writer.When(source, writer.Call(typeof(string), "IsNullOrEmpty", new[] { typeof(string) }, null, writer.Get(VariableKind.Object, variable)).result);
            var own = writer.Member(typeof(BSObjectId), "Id");
            var set = writer.Set(VariableKind.Object, variable, writer.Join(start, own));
            writer.Flow(isEmpty.ifTrue, set.assign);
            writer.Flow(set.assigned, then);
            writer.Flow(isEmpty.ifFalse, then);
        }
    }
}
