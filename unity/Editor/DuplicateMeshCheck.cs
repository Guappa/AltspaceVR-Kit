using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using UnityEditor;
using UnityEngine;

namespace AltspaceVRKit.SceneChecks
{
    public static class DuplicateMeshCheck
    {
        const string Rule = "draw-calls-duplicate-mesh";

        [MenuItem(DrawCallScene.MenuRoot + "Report duplicate meshes")]
        static void ReportFromMenu() => Debug.Log(Report());

        public static string Report() => Report(DrawCallScene.Renderers());

        public static string Report(IEnumerable<Renderer> renderers)
        {
            var users = renderers.Where(renderer => renderer != null).Distinct()
                .Select(renderer => (renderer, mesh: DrawCallScene.MeshOf(renderer))).Where(entry => entry.mesh != null)
                .GroupBy(entry => entry.mesh).ToArray();
            var report = new StringBuilder("Duplicate meshes: exact buffer content, including vertices, normals, all UVs, indices, submesh layout and bounds. Read-only, including non-readable imports.\n");
            report.AppendLine("Different vertex order or buffer layouts are not matched. Skinning and blend shapes are not compared. Sharing an asset saves stored geometry, not renderer draws; other asset references can keep a duplicate alive.");
            var fingerprints = new List<(Mesh mesh, Renderer[] users, string hash, long bytes)>();
            foreach (var group in users)
            {
                var mesh = group.Key;
                if (mesh.bindposeCount > 0 || mesh.blendShapeCount > 0)
                {
                    report.AppendLine($"Not checked: {DrawCallScene.AssetLabel(mesh)} has skinning or blend shapes; compare those before sharing it.");
                    continue;
                }
                var (hash, bytes) = Fingerprint(mesh);
                fingerprints.Add((mesh, group.Select(entry => entry.renderer).ToArray(), hash, bytes));
            }
            var duplicates = fingerprints.GroupBy(entry => entry.hash).Where(group => group.Count() > 1).ToArray();
            long saving = 0;
            var findings = new DrawCallScene.Findings(report, Rule);
            foreach (var group in duplicates.OrderByDescending(group => group.Skip(1).Sum(entry => entry.bytes)))
            {
                var copies = group.ToArray();
                var bytes = copies.Skip(1).Sum(entry => entry.bytes);
                saving += bytes;
                report.AppendLine($"\nDuplicate group: {copies.Length} distinct meshes; potential vertex/index buffer saving: {bytes} bytes ({copies.Length - 1} copies).");
                foreach (var copy in copies)
                    foreach (var renderer in copy.users)
                        findings.Append(renderer, DrawCallScene.AssetLabel(copy.mesh));
            }
            report.AppendLine($"\nDuplicate groups: {duplicates.Length}; potential buffer saving: {saving} bytes. Estimates exclude CPU copies, compression and asset overhead; check the Bundle Analyzer after sharing.");
            findings.Complete();
            return report.ToString();
        }

        public static void Accept(Renderer renderer, string reason) => DrawCallScene.Accept(Rule, renderer, reason);

        static (string hash, long bytes) Fingerprint(Mesh mesh)
        {
            using var snapshot = MeshUtility.AcquireReadOnlyMeshData(mesh);
            var data = snapshot[0];
            using var hash = SHA256.Create();
            using var stream = new CryptoStream(Stream.Null, hash, CryptoStreamMode.Write);
            using var writer = new BinaryWriter(stream);
            writer.Write(data.vertexCount);
            writer.Write((int)data.indexFormat);
            var attributes = mesh.GetVertexAttributes();
            writer.Write(attributes.Length);
            foreach (var attribute in attributes)
            {
                writer.Write((int)attribute.attribute);
                writer.Write((int)attribute.format);
                writer.Write(attribute.dimension);
                writer.Write(attribute.stream);
            }
            long bytes = 0;
            writer.Write(data.vertexBufferCount);
            for (var index = 0; index < data.vertexBufferCount; index++)
            {
                var buffer = data.GetVertexData<byte>(index);
                writer.Write(buffer.Length);
                writer.Write(buffer.ToArray());
                bytes += buffer.Length;
            }
            var indices = data.GetIndexData<byte>();
            writer.Write(indices.Length);
            writer.Write(indices.ToArray());
            bytes += indices.Length;
            writer.Write(data.subMeshCount);
            for (var index = 0; index < data.subMeshCount; index++)
            {
                var submesh = data.GetSubMesh(index);
                writer.Write((int)submesh.topology);
                writer.Write(submesh.indexStart);
                writer.Write(submesh.indexCount);
                writer.Write(submesh.baseVertex);
                writer.Write(submesh.firstVertex);
                writer.Write(submesh.vertexCount);
                WriteBounds(writer, submesh.bounds);
            }
            WriteBounds(writer, mesh.bounds);
            writer.Flush();
            stream.FlushFinalBlock();
            return (BitConverter.ToString(hash.Hash).Replace("-", ""), bytes);
        }

        static void WriteBounds(BinaryWriter writer, Bounds bounds)
        {
            writer.Write(bounds.center.x);
            writer.Write(bounds.center.y);
            writer.Write(bounds.center.z);
            writer.Write(bounds.size.x);
            writer.Write(bounds.size.y);
            writer.Write(bounds.size.z);
        }
    }
}
