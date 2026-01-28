import { describe, it, expect } from "vitest";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { parseMoves, buildMoveTree, serializeTree, mergeVariations, formatPgn } = require("./pgn.js");

describe("parseMoves", () => {
  it("parses simple white+black moves", () => {
    const moves = parseMoves("1.e4 e5 2.Nf3 Nc6");
    expect(moves).toEqual([
      { ply: 0, san: "e4" },
      { ply: 1, san: "e5" },
      { ply: 2, san: "Nf3" },
      { ply: 3, san: "Nc6" },
    ]);
  });

  it("parses spaced format: 1. e4 e5 2. Nf3", () => {
    const moves = parseMoves("1. e4 e5 2. Nf3 Nc6");
    expect(moves).toEqual([
      { ply: 0, san: "e4" },
      { ply: 1, san: "e5" },
      { ply: 2, san: "Nf3" },
      { ply: 3, san: "Nc6" },
    ]);
  });

  it("parses black-start: 1...e5 2.Nf3", () => {
    const moves = parseMoves("1...e5 2.Nf3");
    expect(moves).toEqual([
      { ply: 1, san: "e5" },
      { ply: 2, san: "Nf3" },
    ]);
  });

  it("parses prefixed format: 1.d4 Nf6 2.c4 e6", () => {
    const moves = parseMoves("1.d4 Nf6 2.c4 e6");
    expect(moves).toEqual([
      { ply: 0, san: "d4" },
      { ply: 1, san: "Nf6" },
      { ply: 2, san: "c4" },
      { ply: 3, san: "e6" },
    ]);
  });

  it("handles plain moves without numbers", () => {
    // After setting ply via a number, subsequent plain moves increment
    const moves = parseMoves("1.e4 e5 Nf3");
    expect(moves).toEqual([
      { ply: 0, san: "e4" },
      { ply: 1, san: "e5" },
      { ply: 2, san: "Nf3" },
    ]);
  });
});

describe("buildMoveTree", () => {
  it("merges two variations with shared prefix", () => {
    const tree = buildMoveTree([
      { pgn: "1.e4 e5 2.Nf3" },
      { pgn: "1.e4 e5 2.Bc4" },
    ]);
    expect(tree.children).toHaveLength(1); // 1.e4
    expect(tree.children[0].san).toBe("e4");
    expect(tree.children[0].children).toHaveLength(1); // e5
    const e5 = tree.children[0].children[0];
    expect(e5.children).toHaveLength(2); // Nf3 and Bc4
    expect(e5.children[0].san).toBe("Nf3");
    expect(e5.children[1].san).toBe("Bc4");
  });

  it("handles three variations with nested branching", () => {
    const tree = buildMoveTree([
      { pgn: "1.e4 e5 2.Nf3 Nc6 3.Bb5" },
      { pgn: "1.e4 e5 2.Bc4 Nc6" },
      { pgn: "1.e4 c5" },
    ]);
    expect(tree.children).toHaveLength(1); // e4
    const e4 = tree.children[0];
    expect(e4.children).toHaveLength(2); // e5 and c5
  });
});

describe("serializeTree", () => {
  it("serializes a single line", () => {
    const result = mergeVariations([{ pgn: "1.e4 e5 2.Nf3" }]);
    expect(result).toBe("1. e4 e5 2. Nf3");
  });

  it("serializes two variations diverging at white move", () => {
    const result = mergeVariations([
      { pgn: "1.e4 e5 2.Nf3" },
      { pgn: "1.e4 e5 2.Bc4" },
    ]);
    expect(result).toBe("1. e4 e5 2. Nf3 ( 2. Bc4 )");
  });

  it("serializes two variations diverging at black move", () => {
    const result = mergeVariations([
      { pgn: "1.e4 e5" },
      { pgn: "1.e4 c5" },
    ]);
    expect(result).toBe("1. e4 e5 ( 1... c5 )");
  });

  it("includes move number after closing paren", () => {
    const result = mergeVariations([
      { pgn: "1.e4 e5 2.Nf3 Nc6 3.Bb5" },
      { pgn: "1.e4 e5 2.Bc4 Nc6" },
    ]);
    expect(result).toBe("1. e4 e5 2. Nf3 ( 2. Bc4 Nc6 ) 2... Nc6 3. Bb5");
  });

  it("handles nested variations", () => {
    const result = mergeVariations([
      { pgn: "1.e4 e5 2.Nf3 Nc6 3.Bb5" },
      { pgn: "1.e4 e5 2.Nf3 d6" },
      { pgn: "1.e4 e5 2.Bc4" },
    ]);
    // Bc4 is alternative to Nf3 (RAV right after Nf3), then Nf3's subtree continues
    expect(result).toBe(
      "1. e4 e5 2. Nf3 ( 2. Bc4 ) 2... Nc6 ( 2... d6 ) 3. Bb5"
    );
  });

  it("handles empty variations", () => {
    expect(mergeVariations([])).toBe("");
    expect(mergeVariations(null)).toBe("");
  });
});

describe("formatPgn", () => {
  it("includes all Seven Tag Roster headers in order", () => {
    const pgn = formatPgn({ event: "My Event", movetext: "1. e4 e5" });
    const lines = pgn.split("\n");
    expect(lines[0]).toBe('[Event "My Event"]');
    expect(lines[1]).toBe('[Site "?"]');
    expect(lines[2]).toBe('[Date "????.??.??"]');
    expect(lines[3]).toBe('[Round "?"]');
    expect(lines[4]).toBe('[White "?"]');
    expect(lines[5]).toBe('[Black "?"]');
    expect(lines[6]).toBe('[Result "*"]');
  });

  it("has blank line between headers and movetext", () => {
    const pgn = formatPgn({ event: "Test", movetext: "1. e4" });
    expect(pgn).toContain(']\n\n1. e4');
  });

  it("result tag matches termination marker", () => {
    const pgn = formatPgn({ event: "Test", result: "1-0", movetext: "1. e4 e5" });
    expect(pgn).toContain('[Result "1-0"]');
    expect(pgn.trimEnd().endsWith("1-0")).toBe(true);
  });

  it("ends with * by default", () => {
    const pgn = formatPgn({ event: "Test", movetext: "1. e4" });
    expect(pgn.trimEnd().endsWith("*")).toBe(true);
  });

  it("includes extra tags after Seven Tag Roster", () => {
    const pgn = formatPgn({ event: "Test", extra: { Chapter: "Ch1" }, movetext: "1. e4" });
    expect(pgn).toContain('[Chapter "Ch1"]');
    const lines = pgn.split("\n");
    expect(lines[7]).toBe('[Chapter "Ch1"]');
  });
});

describe("real-world: Bogo Indian variations", () => {
  it("merges typical Bogo Indian lines", () => {
    const result = mergeVariations([
      { pgn: "1.d4 Nf6 2.c4 e6 3.Nf3 Bb4+" },
      { pgn: "1.d4 Nf6 2.c4 e6 3.Nf3 b6" },
    ]);
    expect(result).toBe("1. d4 Nf6 2. c4 e6 3. Nf3 Bb4+ ( 3... b6 )");
  });
});
