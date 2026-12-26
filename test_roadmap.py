"""Regression tests for the study desk and lecture composer."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import roadmap_bridge as bridge


class RoadmapTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.roadmap = bridge.parse_roadmap(
            Path(__file__).with_name("roadmap.example.md"), self.root / "checks.json", {}
        )

    def test_example_status_and_context(self):
        self.assertEqual(self.roadmap["frontier"]["activeItem"], "P1.2")
        nodes = {node["id"]: node for node in self.roadmap["nodes"]}
        self.assertEqual(nodes["P1.1"]["status"], "done")
        self.assertEqual(nodes["P1.2"]["status"], "active")
        self.assertTrue(nodes["P1.2"]["skips"][0].startswith("Unbounded"))
        self.assertEqual(nodes["G1.1"]["estimatedText"], "")

    @patch.multiple(bridge, PdfReader=None, PdfWriter=None)
    def test_only_pdf_extraction_requires_pypdf(self):
        digest = bridge.build_roadmap_spine_digest(self.roadmap)
        self.assertIn("P1.2", digest)
        result = bridge.slice_node_pdfs(self.roadmap, "P1.2")
        self.assertEqual(result["attachments"], [])
        pdf = self.root / "source.pdf"
        pdf.touch()
        result["node"]["refs"] = [{"path": str(pdf)}]
        with self.assertRaisesRegex(RuntimeError, "pypdf"):
            bridge.slice_node_pdfs(self.roadmap, "P1.2")
