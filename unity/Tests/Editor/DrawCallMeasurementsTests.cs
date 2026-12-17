using System;
using NUnit.Framework;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class DrawCallMeasurementsTests
    {
        static DrawCallMeasurements.Sample Sample(string name, int batches, int setPass, int draws, int triangles) =>
            new DrawCallMeasurements.Sample
            {
                view = new DrawCallMeasurements.Viewpoint { name = name, position = new Vector3(1, 2, 3) },
                batches = batches, setPassCalls = setPass, drawCalls = draws, triangles = triangles, projection = "fixture projection",
            };

        static string Report(params DrawCallMeasurements.Sample[] samples) => DrawCallMeasurements.Report(
            new DrawCallMeasurements.MeasurementReport { configuration = "fixture", samples = samples });

        [Test]
        public void ReportDiffMatchesNamesInsteadOfOrderAndSubtractsEveryCounter()
        {
            var before = Report(Sample("entrance", 20, 8, 24, 200), Sample("corner", 10, 3, 12, 100));
            var after = Report(Sample("corner", 12, 4, 14, 110), Sample("entrance", 15, 6, 18, 180));
            var diff = DrawCallMeasurements.Diff(before, after);
            StringAssert.Contains("entrance: Batches -5, SetPass -2, draw calls -6, triangles -20", diff);
            StringAssert.Contains("corner: Batches +2, SetPass +1, draw calls +2, triangles +10", diff);
        }

        [Test]
        public void ReportDiffNamesMissingAndAddedViews()
        {
            var diff = DrawCallMeasurements.Diff(Report(Sample("removed", 1, 1, 1, 1)), Report(Sample("added", 1, 1, 1, 1)));
            StringAssert.Contains("removed: missing after", diff);
            StringAssert.Contains("added: added after", diff);
        }

        [TestCase("position")]
        [TestCase("rotation")]
        [TestCase("projection")]
        public void ReportDiffRejectsChangedView(string changed)
        {
            var before = Sample("view", 10, 10, 10, 10);
            var after = Sample("view", 1, 1, 1, 1);
            if (changed == "position") after.view.position += Vector3.right;
            if (changed == "rotation") after.view.rotation = Quaternion.Euler(0, 20, 0);
            if (changed == "projection") after.projection = "another projection";
            var diff = DrawCallMeasurements.Diff(Report(before), Report(after));
            StringAssert.Contains("not comparable", diff);
            StringAssert.DoesNotContain("Batches -9", diff);
        }

        [Test]
        public void ReportDiffRejectsDifferentConfiguration()
        {
            var changed = new DrawCallMeasurements.MeasurementReport { configuration = "another scenario", samples = new[] { Sample("view", 1, 1, 1, 1) } };
            StringAssert.Contains("Not comparable", DrawCallMeasurements.Diff(Report(Sample("view", 10, 10, 10, 10)), DrawCallMeasurements.Report(changed)));
        }

        [Test]
        public void MalformedAndAmbiguousReportsExplainHowToRecapture()
        {
            var valid = Report(Sample("view", 1, 1, 1, 1));
            Assert.Throws<ArgumentException>(() => DrawCallMeasurements.Diff("{}", valid));
            Assert.Throws<ArgumentException>(() => DrawCallMeasurements.Diff(Report(Sample("same", 1, 1, 1, 1), Sample("same", 2, 2, 2, 2)), valid));
            Assert.Throws<ArgumentException>(() => DrawCallMeasurements.WriteReport(valid, "../escape.json"));
        }

        [Test]
        public void CaptureRejectsEditModeInsteadOfReadingStaleCounters()
        {
            Assert.Throws<InvalidOperationException>(() => DrawCallMeasurements.CaptureViews(null,
                new[] { new DrawCallMeasurements.Viewpoint { name = "view" } }, "fixture", _ => { }));
        }
    }
}
