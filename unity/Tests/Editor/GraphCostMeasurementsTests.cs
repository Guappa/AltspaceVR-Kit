using System;
using NUnit.Framework;
using Unity.VisualScripting;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class GraphCostMeasurementsTests
    {
        static FlowGraph Graph(params IUnit[] units)
        {
            var graph = new FlowGraph();
            foreach (var unit in units) graph.units.Add(unit);
            return graph;
        }

        static SubgraphUnit Holding(FlowGraph graph)
        {
            var unit = new SubgraphUnit();
            unit.nest.SwitchToEmbed(graph);
            return unit;
        }

        [TestCase(typeof(Update))]
        [TestCase(typeof(LateUpdate))]
        [TestCase(typeof(FixedUpdate))]
        [TestCase(typeof(OnKeyboardInput))]
        [TestCase(typeof(OnMouseInput))]
        [TestCase(typeof(OnButtonInput))]
        [TestCase(typeof(OnTimerElapsed))]
        [TestCase(typeof(Timer))]
        [TestCase(typeof(Cooldown))]
        public void AGraphWithAPerFrameEventRunsEveryFrame(Type unit) =>
            Assert.IsTrue(GraphCostMeasurements.RunsEveryFrame(Graph((IUnit)Activator.CreateInstance(unit))));

        [Test]
        public void AGraphWithOnlyOtherEventsDoesNot() => Assert.IsFalse(GraphCostMeasurements.RunsEveryFrame(Graph(new Start(), new OnEnable())));

        [Test]
        public void APerFrameEventInASubgraphCounts()
        {
            Assert.IsTrue(GraphCostMeasurements.RunsEveryFrame(Graph(Holding(Graph(new Update())))));
            Assert.IsFalse(GraphCostMeasurements.RunsEveryFrame(Graph(Holding(Graph(new Start())))));
        }

        [Test]
        public void OnlyWaitsThatBeginAtOnStartKeepAGraphFromBeingSwitched()
        {
            Assert.IsTrue(GraphCostMeasurements.WaitsFromStart(Graph(Holding(Graph(new Start { coroutine = true })))));
            Assert.IsFalse(GraphCostMeasurements.WaitsFromStart(Graph(new Start(), new OnEnable { coroutine = true })));
        }

        [Test]
        public void TheReportNamesTheCostliestKindFirst()
        {
            var report = GraphCostMeasurements.Report(12.5, new[]
            {
                new GraphCostMeasurements.Cost { kind = "lamp x4", scriptMs = 0.2, wholeLoopMs = 0.3 },
                new GraphCostMeasurements.Cost { kind = "machine x30", scriptMs = 3.25, wholeLoopMs = 3.5 },
            });
            StringAssert.StartsWith("The player loop takes 12.50 ms", report);
            Assert.Less(report.IndexOf("3.25 ms  machine x30  (whole loop 3.50)", StringComparison.Ordinal), report.IndexOf("0.20 ms  lamp x4", StringComparison.Ordinal));
        }

        [Test]
        public void MeasuringOutsidePlayModeSaysWhatToDo() =>
            StringAssert.Contains("Press Play", Assert.Throws<InvalidOperationException>(() => GraphCostMeasurements.Measure(_ => { })).Message);
    }
}
