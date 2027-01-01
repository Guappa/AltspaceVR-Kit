using Unity.VisualScripting;

namespace AltspaceVRKit
{
    // Lays a run of steps that always follow one another, however their calls and sets differ.
    internal sealed class GraphPath
    {
        readonly GraphWriter writer;
        public ControlOutput End { get; private set; }

        public GraphPath(GraphWriter writer, ControlOutput start)
        {
            this.writer = writer;
            End = start;
        }

        GraphPath Then(ControlInput enter, ControlOutput exit)
        {
            writer.Flow(End, enter);
            End = exit;
            return this;
        }

        public GraphPath Do(InvokeMember call) => Then(call.enter, call.exit);
        public GraphPath Do(SetMember change) => Then(change.assign, change.assigned);
        public GraphPath Do(SetVariable change) => Then(change.assign, change.assigned);
    }
}
