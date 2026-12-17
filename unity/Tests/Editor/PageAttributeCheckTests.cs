using NUnit.Framework;

namespace AltspaceVRKit.SceneChecks.Tests
{
    public sealed class PageAttributeCheckTests
    {
        [TestCase("<html world-asset>")]
        [TestCase("<html world-asset hide-space-info lang='en'>")]
        [TestCase("<html lang='en' hide-space-info world-asset>")]
        [TestCase("<!doctype html><HTML WORLD-ASSET>")]
        [TestCase("<html title='a > b' world-asset>")]
        [TestCase("<html world-asset='https://world.example'>")]
        [TestCase("<HTML WORLD-ASSET=HTTPS://world.example/scene>")]
        [TestCase("<html world-asset='https://[::1]:443/'>")]
        public void AcceptsBareAttribute(string html) =>
            Assert.IsNull(PageAttributeCheck.Problem(html, PageAttributeCheck.LoadRules()));

        [TestCase("<html hide-space-info>", "missing world-asset")]
        [TestCase("<html world-asset='host'>", "invalid value")]
        [TestCase("<html world-asset=''>", "invalid value")]
        [TestCase("<html world-asset=host>", "invalid value")]
        [TestCase("<html world-asset='http://world.example'>", "invalid value")]
        [TestCase("<html world-asset='//world.example'>", "invalid value")]
        [TestCase("<html world-asset='https://'>", "invalid value")]
        [TestCase("<html world-asset='https://world.example:99999'>", "invalid value")]
        [TestCase("<body></body>", "No <html>")]
        [TestCase("<!-- <html world-asset> --><html>", "missing world-asset")]
        [TestCase("<script>const text = '<html world-asset>';</script>", "No <html>")]
        [TestCase("<html title='world-asset'>", "missing world-asset")]
        public void ExplainsInvalidPage(string html, string expected)
        {
            var problem = PageAttributeCheck.Problem(html, PageAttributeCheck.LoadRules());
            StringAssert.Contains(expected, problem);
            StringAssert.Contains("players can fall", problem);
            StringAssert.Contains("#page-attributes", problem);
        }
    }
}
