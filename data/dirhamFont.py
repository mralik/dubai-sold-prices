"""Adds the UAE dirham symbol to the site's two Latin fonts.

"AED 1.2M" stays "AED 1.2M" in the text, so copying, screen readers and search engines still get the
currency code. The font draws the three letters as the symbol. Before a word ("AED per sq ft") they stay
letters, because the Central Bank's guideline keeps the symbol for amounts.

Run it again only after updating the @fontsource packages:  python3 data/dirhamFont.py
It needs: pip install fonttools brotli
"""
import re
from io import StringIO
from pathlib import Path

from fontTools.feaLib.builder import addOpenTypeFeatures
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont

APP = Path(__file__).resolve().parent.parent
FONTS = APP / "web/src/fonts"
# The space after the symbol, as a share of the letter size, less what a normal space already gives.
SOURCES = {"inter": -0.08, "plus-jakarta-sans": 0.02}
NAME = "dirham"
RULES = """
lookup symbol { sub A E D by dirham; } symbol;
lookup amounts { ignore sub A' E' D' space [a-z]; sub A' lookup symbol E' D'; } amounts;
feature ccmp { lookup amounts; } ccmp;
"""


def add_symbol(family: str, gap: float) -> None:
    font = TTFont(APP / f"node_modules/@fontsource-variable/{family}/files/{family}-latin-wght-normal.woff2")
    size = font["head"].unitsPerEm
    svg = (FONTS / "dirham.svg").read_text()
    width = float(re.search(r'viewBox="0 0 ([\d.]+) 1000"', svg)[1])
    # As tall as the digits, on the same line.
    scale = font["OS/2"].sCapHeight / 1000
    left = round(size * 0.03)

    pen = TTGlyphPen(None)
    parse_path(re.search(r' d="([^"]+)"', svg)[1], TransformPen(Cu2QuPen(pen, size / 2000), (scale, 0, 0, -scale, left, 1000 * scale)))
    glyph = pen.glyph()

    variations, widths = font["gvar"].variations, font["HVAR"].table.AdvWidthMap.mapping
    font.setGlyphOrder([*font.getGlyphOrder(), NAME])
    font["glyf"][NAME] = glyph
    font["hmtx"][NAME] = (round(left + width * scale + gap * size), left)
    # The shape is official, so it's the same at every weight.
    variations[NAME] = []
    widths[NAME] = 0xFFFFFFFF
    font["GDEF"].table.GlyphClassDef.classDefs[NAME] = 1

    # The rules are built in an empty table, then added after the font's own.
    own = font["GSUB"]
    del font["GSUB"]
    addOpenTypeFeatures(font, StringIO(RULES), tables=["GSUB"])
    added = font["GSUB"].table.LookupList.Lookup
    table = own.table
    first = len(table.LookupList.Lookup)
    for lookup in added:
        for part in lookup.SubTable:
            for ruleset in getattr(part, "ChainSubRuleSet", None) or []:
                for rule in ruleset.ChainSubRule if ruleset else []:
                    for record in rule.SubstLookupRecord:
                        record.LookupListIndex += first
            for record in getattr(part, "SubstLookupRecord", None) or []:
                record.LookupListIndex += first
    main = next(i for record in font["GSUB"].table.FeatureList.FeatureRecord for i in record.Feature.LookupListIndex)
    table.LookupList.Lookup.extend(added)
    table.LookupList.LookupCount = len(table.LookupList.Lookup)
    features = [record.Feature for record in table.FeatureList.FeatureRecord if record.FeatureTag == "ccmp"]
    assert features, f"{family} has no ccmp feature"
    for feature in features:
        feature.LookupListIndex = [*feature.LookupListIndex, first + main]
        feature.LookupCount = len(feature.LookupListIndex)
    # Every language the font knows has to use one of them.
    for script in table.ScriptList.ScriptRecord:
        for language in [script.Script.DefaultLangSys, *(item.LangSys for item in script.Script.LangSysRecord)]:
            assert any(table.FeatureList.FeatureRecord[i].FeatureTag == "ccmp" for i in language.FeatureIndex), family
    font["GSUB"] = own

    font.flavor = "woff2"
    target = FONTS / f"{family}-latin-wght-normal.woff2"
    font.save(target)
    print(target.relative_to(APP), f"{target.stat().st_size / 1024:.1f} KB")


for name, space in SOURCES.items():
    add_symbol(name, space)
