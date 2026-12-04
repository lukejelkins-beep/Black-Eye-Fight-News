"""scripts/build-ufc-former-champions.py: reign length and defences from the list of UFC champions (owner, 4 Dec 2026)."""
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "former_champions", Path(__file__).resolve().parent.parent / "scripts/build-ufc-former-champions.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

ROW = "<tr><td>{n}</td><td>{who}</td><td>{ev}</td><td>{date}</td><td>{days}</td><td>{defs}</td></tr>"


def page():
    """Every section the parser needs, the heavyweight one with real rows; the women's anchors as the page endpoint
    spells them (an apostrophe, not .27)."""
    rows = [
        ROW.format(n="No.", who="Name", ev="Event", date="Date", days="Reign (total)", defs="Defenses"),
        ROW.format(n="3", who="Randy Couture", ev="UFC Japan", date="Dec 21, 1997", days="? days", defs=""),
        ROW.format(n="17", who="Cain Velasquez (2)", ev="UFC 155", date="Dec 29, 2012", days="896 days (1,281 days)",
                   defs="1. def. Antônio Silva at UFC 160 on May 25, 2013 2. def. Junior dos Santos at UFC 166"),
        ROW.format(n="—", who="Tom Aspinall def. Sergei Pavlovich for interim title", ev="UFC 295", date="Nov 11, 2023",
                   days="—", defs="1. def. Curtis Blaydes at UFC 304"),
        ROW.format(n="24", who="Tom Aspinall promoted to undisputed champion", ev="—", date="Jun 21, 2025",
                   days="450 days", defs="NC. vs. Ciryl Gane at UFC 321 on Oct 25, 2025"),
        ROW.format(n="25", who="Ciryl Gane promoted to undisputed champion", ev="—", date="Sep 14, 2026",
                   days="80 days (incumbent)", defs="1. def. Josh Hokit at UFC 334<sup>[1]</sup>"),
    ]
    out = []
    for anchor in m.DIVISIONS:
        out.append(f'<h2 id="{anchor.replace(".27", chr(39))}">x</h2><table>{"".join(rows) if anchor == "Heavyweight_Championship" else ""}</table>')
    return "".join(out)


class Reigns(unittest.TestCase):
    def test_days_defences_and_incumbent(self):
        heavy = [r for r in m.reigns(page()) if r["division"] == "heavyweight"]
        by = {(r["name"], r["won"]): r for r in heavy}
        self.assertEqual(by[("Cain Velasquez", "2012-12-29")]["days"], 896, "this reign, not the bracketed total")
        self.assertEqual(by[("Cain Velasquez", "2012-12-29")]["defences"], 2)
        self.assertIsNone(by[("Randy Couture", "1997-12-21")]["days"])
        self.assertEqual(by[("Tom Aspinall", "2025-06-21")]["defences"], 0, "a no contest is not a defence")
        gane = by[("Ciryl Gane", "2026-09-14")]
        self.assertEqual((gane["days"], gane["incumbent"], gane["defences"]), (80, True, 1))
        interim = by[("Tom Aspinall", "2023-11-11")]
        self.assertTrue(interim["interim"])
        self.assertIsNone(interim["days"])

    def test_helpers(self):
        self.assertEqual(m.reign_days("1,501 days"), (1501, False))
        self.assertEqual(m.reign_days("—"), (None, False))
        self.assertEqual(m.defences_in(""), 0)


if __name__ == "__main__":
    unittest.main()
