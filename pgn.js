/**
 * PGN merge utilities — shared between browser (popup.js) and Node (tests).
 *
 * In the browser, functions are attached to globalThis.
 * In Node/CJS, they are exported via module.exports.
 */

/**
 * Parse a PGN move string into an array of { ply, san } objects.
 * Handles formats: "1.e4 e5 2.Nf3" and "1. e4 e5 2. Nf3 Nc6"
 * Each half-move gets a ply: white's 1st move = ply 0, black's 1st = ply 1, etc.
 */
function parseMoves(pgn) {
  const moves = [];
  const tokens = pgn.trim().split(/\s+/);
  let ply = 0;

  for (const token of tokens) {
    // Pure move number like "1." or "12."
    if (/^\d+\.$/.test(token)) {
      ply = (parseInt(token) - 1) * 2;
      continue;
    }
    // Black move number like "1..." or "12..."
    if (/^\d+\.{2,3}$/.test(token)) {
      ply = (parseInt(token) - 1) * 2 + 1;
      continue;
    }
    // Move number prefixed to move like "1.e4" or "12.Nf3"
    const whitePrefix = token.match(/^(\d+)\.([A-Za-z].*)$/);
    if (whitePrefix) {
      ply = (parseInt(whitePrefix[1]) - 1) * 2;
      moves.push({ ply, san: whitePrefix[2] });
      ply++;
      continue;
    }
    // Black prefixed like "1...e5"
    const blackPrefix = token.match(/^(\d+)\.{2,3}([A-Za-z].*)$/);
    if (blackPrefix) {
      ply = (parseInt(blackPrefix[1]) - 1) * 2 + 1;
      moves.push({ ply, san: blackPrefix[2] });
      ply++;
      continue;
    }
    // Plain move (no number prefix)
    if (/^[A-Za-z]/.test(token)) {
      moves.push({ ply, san: token });
      ply++;
    }
  }
  return moves;
}

/**
 * Build a move tree from multiple variations.
 * Each node: { ply, san, children: [node] }
 * Nodes are matched by (ply, san) so identical positions merge.
 */
function buildMoveTree(variations) {
  const root = { ply: -1, san: null, children: [] };
  for (const v of variations) {
    const moves = parseMoves(v.pgn);
    let node = root;
    for (const m of moves) {
      let child = node.children.find((c) => c.ply === m.ply && c.san === m.san);
      if (!child) {
        child = { ply: m.ply, san: m.san, children: [] };
        node.children.push(child);
      }
      node = child;
    }
  }
  return root;
}

/**
 * Serialize the move tree to PGN with proper variation parentheses.
 *
 * PGN export format:
 * - White moves: "N. san" (space after dot)
 * - Black moves: "san" normally, or "N... san" when forced (start of RAV or after ")")
 * - RAVs enclosed in ( )
 * - Move number reminder after closing )
 */
function serializeTree(root) {
  const parts = [];

  function fmt(san, ply, forceNumber) {
    const num = Math.floor(ply / 2) + 1;
    if (ply % 2 === 0) return `${num}. ${san}`;
    if (forceNumber) return `${num}... ${san}`;
    return san;
  }

  function emitSubtree(node, forceNumber) {
    // Recursively emit a subtree. node.san is emitted first.
    if (!node || !node.san) return;

    parts.push(fmt(node.san, node.ply, forceNumber));

    if (node.children.length === 0) return;

    const mainChild = node.children[0];

    if (node.children.length > 1) {
      // Emit mainline child move first
      parts.push(fmt(mainChild.san, mainChild.ply, false));

      // Then RAVs (alternatives to mainChild)
      for (let i = 1; i < node.children.length; i++) {
        parts.push("(");
        emitSubtree(node.children[i], true);
        parts.push(")");
      }

      // Continue mainChild's subtree (its children) with move number reminder
      if (mainChild.children.length > 0) {
        emitNode(mainChild, true);
      }
    } else {
      emitSubtree(mainChild, false);
    }
  }

  // Emit only the children of a node (not the node itself)
  function emitNode(node, forceNumber) {
    if (node.children.length === 0) return;
    const mainChild = node.children[0];

    if (node.children.length > 1) {
      parts.push(fmt(mainChild.san, mainChild.ply, forceNumber));
      for (let i = 1; i < node.children.length; i++) {
        parts.push("(");
        emitSubtree(node.children[i], true);
        parts.push(")");
      }
      if (mainChild.children.length > 0) {
        emitNode(mainChild, true);
      }
    } else {
      emitSubtree(mainChild, forceNumber);
    }
  }

  if (root.children.length === 0) return "";

  if (root.children.length > 1) {
    emitSubtree(root.children[0], true);
    for (let i = 1; i < root.children.length; i++) {
      parts.push("(");
      emitSubtree(root.children[i], true);
      parts.push(")");
    }
  } else {
    emitSubtree(root.children[0], true);
  }

  return parts.join(" ");
}

function mergeVariations(variations) {
  if (!variations || variations.length === 0) return "";
  const tree = buildMoveTree(variations);
  return serializeTree(tree);
}

/**
 * Format a complete PGN string with Seven Tag Roster + movetext.
 * @param {object} opts
 * @param {string} opts.event - Event name
 * @param {string} [opts.site] - Site (default "?")
 * @param {string} [opts.date] - Date (default "????.??.??")
 * @param {string} [opts.round] - Round (default "?")
 * @param {string} [opts.white] - White player (default "?")
 * @param {string} [opts.black] - Black player (default "?")
 * @param {string} [opts.result] - Result (default "*")
 * @param {object} [opts.extra] - Additional tags (e.g. { Chapter: "name" })
 * @param {string} opts.movetext - The movetext body
 */
function formatPgn(opts) {
  const event = opts.event || "?";
  const site = opts.site || "?";
  const date = opts.date || "????.??.??";
  const round = opts.round || "?";
  const white = opts.white || "?";
  const black = opts.black || "?";
  const result = opts.result || "*";
  const movetext = opts.movetext || "";

  const headers = [
    `[Event "${event}"]`,
    `[Site "${site}"]`,
    `[Date "${date}"]`,
    `[Round "${round}"]`,
    `[White "${white}"]`,
    `[Black "${black}"]`,
    `[Result "${result}"]`,
  ];

  if (opts.extra) {
    for (const [key, value] of Object.entries(opts.extra)) {
      headers.push(`[${key} "${value}"]`);
    }
  }

  return headers.join("\n") + "\n\n" + movetext + " " + result + "\n";
}

// In browser: globals. In Node/vitest: attach to globalThis for import.
if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseMoves, buildMoveTree, serializeTree, mergeVariations, formatPgn };
}
