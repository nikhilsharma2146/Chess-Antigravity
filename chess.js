/**
 * chess.js — Anti-Gravity Chess game logic
 * Two-player human vs human chess with full rule enforcement.
 */

// ─── Constants ────────────────────────────────────────────────────────────────

const PIECES = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
};
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

// ─── State ────────────────────────────────────────────────────────────────────

let board, turn, selected, legalMoves, history;
let capturedW, capturedB, enPassant, castlingRights;
let pendingPromo, gameOver;

// ─── Board initialisation ─────────────────────────────────────────────────────

function initBoard() {
  const b = Array(8).fill(null).map(() => Array(8).fill(null));
  const order = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  for (let f = 0; f < 8; f++) {
    b[0][f] = 'b' + order[f];
    b[7][f] = 'w' + order[f];
    b[1][f] = 'bP';
    b[6][f] = 'wP';
  }
  return b;
}

function cloneBoard(b) {
  return b.map(r => r.slice());
}

// ─── Piece helpers ─────────────────────────────────────────────────────────────

function col(p) { return p ? p[0] : null; }
function typ(p) { return p ? p[1] : null; }
function opp(c) { return c === 'w' ? 'b' : 'w'; }
function inBounds(r, f) { return r >= 0 && r < 8 && f >= 0 && f < 8; }

function findKing(b, c) {
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++)
      if (b[r][f] === c + 'K') return [r, f];
  return null;
}

// ─── Attack detection ─────────────────────────────────────────────────────────

function getAttackedByColor(b, c) {
  const sq = new Set();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      if (col(b[r][f]) !== c) continue;
      const t = typ(b[r][f]);
      if (t === 'P') {
        const dir = c === 'w' ? -1 : 1;
        for (const df of [-1, 1])
          if (inBounds(r + dir, f + df)) sq.add((r + dir) * 8 + (f + df));
      } else if (t === 'N') {
        for (const [dr, df] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
          const nr = r + dr, nf = f + df;
          if (inBounds(nr, nf)) sq.add(nr * 8 + nf);
        }
      } else if (t === 'K') {
        for (const [dr, df] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
          const nr = r + dr, nf = f + df;
          if (inBounds(nr, nf)) sq.add(nr * 8 + nf);
        }
      } else {
        const dirs =
          t === 'B' ? [[-1,-1],[-1,1],[1,-1],[1,1]] :
          t === 'R' ? [[-1,0],[1,0],[0,-1],[0,1]] :
                     [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
        for (const [dr, df] of dirs) {
          let nr = r + dr, nf = f + df;
          while (inBounds(nr, nf)) {
            sq.add(nr * 8 + nf);
            if (b[nr][nf]) break;
            nr += dr; nf += df;
          }
        }
      }
    }
  }
  return sq;
}

function inCheck(b, c) {
  const k = findKing(b, c);
  if (!k) return false;
  return getAttackedByColor(b, opp(c)).has(k[0] * 8 + k[1]);
}

// ─── Move generation ──────────────────────────────────────────────────────────

function pseudoMoves(b, r, f, ep, cr) {
  const p = b[r][f];
  if (!p) return [];
  const c = col(p), t = typ(p), moves = [];

  const push = (tr, tf, spec) => {
    if (inBounds(tr, tf)) moves.push({ fr: r, ff: f, tr, tf, special: spec || null });
  };
  const slide = (dr, df) => {
    let nr = r + dr, nf = f + df;
    while (inBounds(nr, nf)) {
      if (b[nr][nf]) { if (col(b[nr][nf]) !== c) push(nr, nf, 'cap'); break; }
      push(nr, nf);
      nr += dr; nf += df;
    }
  };

  if (t === 'P') {
    const dir = c === 'w' ? -1 : 1, startR = c === 'w' ? 6 : 1;
    if (inBounds(r + dir, f) && !b[r + dir][f]) {
      push(r + dir, f);
      if (r === startR && !b[r + 2 * dir][f]) push(r + 2 * dir, f, 'double');
    }
    for (const df of [-1, 1]) {
      if (inBounds(r + dir, f + df)) {
        if (b[r + dir][f + df] && col(b[r + dir][f + df]) !== c) push(r + dir, f + df, 'cap');
        if (ep && ep[0] === r + dir && ep[1] === f + df) push(r + dir, f + df, 'ep');
      }
    }
  } else if (t === 'N') {
    for (const [dr, df] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
      const nr = r + dr, nf = f + df;
      if (inBounds(nr, nf) && col(b[nr][nf]) !== c) push(nr, nf, b[nr][nf] ? 'cap' : null);
    }
  } else if (t === 'B') {
    slide(-1,-1); slide(-1,1); slide(1,-1); slide(1,1);
  } else if (t === 'R') {
    slide(-1,0); slide(1,0); slide(0,-1); slide(0,1);
  } else if (t === 'Q') {
    slide(-1,-1); slide(-1,1); slide(1,-1); slide(1,1);
    slide(-1,0);  slide(1,0);  slide(0,-1); slide(0,1);
  } else if (t === 'K') {
    for (const [dr, df] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
      const nr = r + dr, nf = f + df;
      if (inBounds(nr, nf) && col(b[nr][nf]) !== c) push(nr, nf, b[nr][nf] ? 'cap' : null);
    }
    // Castling
    if (c === 'w' && cr.wK && r === 7 && f === 4) {
      if (cr.wR7 && !b[7][5] && !b[7][6]) push(7, 6, 'castle-k');
      if (cr.wR0 && !b[7][3] && !b[7][2] && !b[7][1]) push(7, 2, 'castle-q');
    }
    if (c === 'b' && cr.bK && r === 0 && f === 4) {
      if (cr.bR7 && !b[0][5] && !b[0][6]) push(0, 6, 'castle-k');
      if (cr.bR0 && !b[0][3] && !b[0][2] && !b[0][1]) push(0, 2, 'castle-q');
    }
  }
  return moves;
}

function applyMoveClone(b, move) {
  const nb = cloneBoard(b);
  const { fr, ff, tr, tf, special } = move;
  const piece = nb[fr][ff];
  const c = col(piece);
  nb[tr][tf] = piece;
  nb[fr][ff] = null;
  if (special === 'ep') nb[fr][tf] = null;
  if (special === 'castle-k') { nb[c === 'w' ? 7 : 0][5] = nb[c === 'w' ? 7 : 0][7]; nb[c === 'w' ? 7 : 0][7] = null; }
  if (special === 'castle-q') { nb[c === 'w' ? 7 : 0][3] = nb[c === 'w' ? 7 : 0][0]; nb[c === 'w' ? 7 : 0][0] = null; }
  return nb;
}

function legalMovesFor(b, r, f, ep, cr) {
  const p = b[r][f];
  if (!p) return [];
  const c = col(p);
  const pseudo = pseudoMoves(b, r, f, ep, cr);
  const legal = [];
  for (const m of pseudo) {
    if (m.special && m.special.startsWith('castle')) {
      const attacked = getAttackedByColor(b, opp(c));
      const passF = m.special === 'castle-k' ? 5 : 3;
      if (attacked.has(m.fr * 8 + 4) || attacked.has(m.fr * 8 + passF) || attacked.has(m.tr * 8 + m.tf)) continue;
    }
    const nb = applyMoveClone(b, m);
    if (!inCheck(nb, c)) legal.push(m);
  }
  return legal;
}

function getAllLegal(b, c, ep, cr) {
  const all = [];
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++)
      if (col(b[r][f]) === c) all.push(...legalMovesFor(b, r, f, ep, cr));
  return all;
}

// ─── Algebraic notation ───────────────────────────────────────────────────────

function toAlg(move, b) {
  const { fr, ff, tr, tf, special } = move;
  if (special === 'castle-k') return 'O-O';
  if (special === 'castle-q') return 'O-O-O';
  const p = b[fr][ff], t = typ(p);
  const cap = b[tr][tf] || (special === 'ep' ? 'ep' : null);
  let s = '';
  if (t !== 'P') s += t;
  else if (cap) s += FILES[ff];
  if (cap) s += 'x';
  s += FILES[tf] + (8 - tr);
  if (t === 'P' && (tr === 0 || tr === 7)) s += '=?'; // replaced after promo choice
  return s;
}

// ─── Game lifecycle ───────────────────────────────────────────────────────────

function newGame() {
  board = initBoard();
  turn = 'w';
  selected = null;
  legalMoves = [];
  history = [];
  capturedW = [];
  capturedB = [];
  enPassant = null;
  castlingRights = { wK: true, wR0: true, wR7: true, bK: true, bR0: true, bR7: true };
  pendingPromo = null;
  gameOver = false;
  document.getElementById('history-panel').innerHTML = '';
  document.getElementById('gameover').classList.remove('show');
  document.getElementById('promo-modal').style.display = 'none';
  render();
}

function saveSnap() {
  history.push({
    board: cloneBoard(board),
    turn,
    capturedW: [...capturedW],
    capturedB: [...capturedB],
    enPassant: enPassant ? [...enPassant] : null,
    castlingRights: { ...castlingRights },
    histHTML: document.getElementById('history-panel').innerHTML,
  });
}

// ─── Click handler ────────────────────────────────────────────────────────────

function handleClick(r, f) {
  if (gameOver || pendingPromo) return;
  if (selected) {
    const m = legalMoves.find(mv => mv.tr === r && mv.tf === f);
    if (m) { executeMove(m); return; }
    if (col(board[r][f]) === turn) {
      selected = [r, f];
      legalMoves = legalMovesFor(board, r, f, enPassant, castlingRights);
    } else {
      selected = null;
      legalMoves = [];
    }
  } else {
    if (col(board[r][f]) === turn) {
      selected = [r, f];
      legalMoves = legalMovesFor(board, r, f, enPassant, castlingRights);
    }
  }
  render();
}

// ─── Execute & special moves ──────────────────────────────────────────────────

function executeMove(move) {
  saveSnap();
  const { fr, ff, tr, tf, special } = move;
  const notation = toAlg(move, board);
  const captured = board[tr][tf] || (special === 'ep' ? board[fr][tf] : null);
  if (captured) {
    if (turn === 'w') capturedW.push(typ(captured));
    else capturedB.push(typ(captured));
  }
  board = applyMoveClone(board, move);
  enPassant = special === 'double' ? [fr + (tr - fr) / 2, ff] : null;

  // Update castling rights
  if (typ(board[tr][tf]) === 'K') {
    if (turn === 'w') castlingRights.wK = false;
    else castlingRights.bK = false;
  }
  if (fr === 7 && ff === 0) castlingRights.wR0 = false;
  if (fr === 7 && ff === 7) castlingRights.wR7 = false;
  if (fr === 0 && ff === 0) castlingRights.bR0 = false;
  if (fr === 0 && ff === 7) castlingRights.bR7 = false;

  addHistory(notation, turn);
  selected = null;
  legalMoves = [];

  // Pawn promotion
  if (typ(board[tr][tf]) === 'P' && (tr === 0 || tr === 7)) {
    pendingPromo = { r: tr, f: tf, color: turn };
    showPromo();
    return;
  }
  turn = opp(turn);
  checkGameOver();
  render();
}

function showPromo() {
  const c = pendingPromo.color;
  const syms = { wQ:'♕', wR:'♖', wB:'♗', wN:'♘', bQ:'♛', bR:'♜', bB:'♝', bN:'♞' };
  const cont = document.getElementById('promo-btns');
  cont.innerHTML = '';
  for (const pt of ['Q', 'R', 'B', 'N']) {
    const btn = document.createElement('button');
    btn.className = 'promo-btn';
    btn.textContent = syms[c + pt];
    btn.onclick = () => finishPromo(pt);
    cont.appendChild(btn);
  }
  document.getElementById('promo-modal').style.display = 'block';
}

function finishPromo(pt) {
  const { r, f, color } = pendingPromo;
  board[r][f] = color + pt;
  pendingPromo = null;
  document.getElementById('promo-modal').style.display = 'none';
  turn = opp(color);
  checkGameOver();
  render();
}

function checkGameOver() {
  const moves = getAllLegal(board, turn, enPassant, castlingRights);
  if (moves.length === 0) {
    const ic = inCheck(board, turn);
    showGameover(
      ic ? 'CHECKMATE' : 'STALEMATE',
      ic ? (opp(turn) === 'w' ? '♔ White Wins!' : '♚ Black Wins!') : 'Draw by Stalemate'
    );
    gameOver = true;
  }
}

function showGameover(title, sub) {
  document.getElementById('go-title').textContent = title;
  document.getElementById('go-sub').textContent = sub;
  document.getElementById('gameover').classList.add('show');
}

// ─── Undo ─────────────────────────────────────────────────────────────────────

function undoMove() {
  if (!history.length) return;
  const snap = history.pop();
  board = snap.board;
  turn = snap.turn;
  capturedW = snap.capturedW;
  capturedB = snap.capturedB;
  enPassant = snap.enPassant;
  castlingRights = snap.castlingRights;
  selected = null;
  legalMoves = [];
  pendingPromo = null;
  gameOver = false;
  document.getElementById('history-panel').innerHTML = snap.histHTML;
  document.getElementById('gameover').classList.remove('show');
  document.getElementById('promo-modal').style.display = 'none';
  render();
}

// ─── Move history panel ───────────────────────────────────────────────────────

function addHistory(notation, c) {
  const panel = document.getElementById('history-panel');
  if (c === 'w') {
    const num = history.length;
    const span = document.createElement('span');
    span.className = 'move-pair';
    span.id = 'mp' + num;
    span.innerHTML = `<span class="mv-num">${num}.</span><span class="mv-w">${notation} </span>`;
    panel.appendChild(span);
  } else {
    const lastPair = panel.querySelector('.move-pair:last-child');
    if (lastPair) {
      const s = document.createElement('span');
      s.className = 'mv-b';
      s.textContent = notation + '  ';
      lastPair.appendChild(s);
    }
  }
  panel.scrollTop = panel.scrollHeight;
}

// ─── Render ───────────────────────────────────────────────────────────────────

function render() {
  const boardEl = document.getElementById('board');
  boardEl.innerHTML = '';

  const check = inCheck(board, turn);
  const kingPos = check ? findKing(board, turn) : null;
  const legalSet = new Set(legalMoves.map(m => m.tr * 8 + m.tf));
  const capSet   = new Set(legalMoves.filter(m => board[m.tr][m.tf] || m.special === 'ep').map(m => m.tr * 8 + m.tf));

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = document.createElement('div');
      sq.className = 'sq ' + ((r + f) % 2 === 0 ? 'light' : 'dark');
      const key = r * 8 + f;

      if (selected && selected[0] === r && selected[1] === f) sq.classList.add('selected');
      if (legalSet.has(key) && !capSet.has(key)) sq.classList.add('legal');
      if (capSet.has(key)) sq.classList.add('legal-cap');
      if (kingPos && kingPos[0] === r && kingPos[1] === f) sq.classList.add('in-check');

      if (board[r][f]) {
        const span = document.createElement('span');
        const pc = col(board[r][f]);
        span.className = 'piece ' + (pc === 'w' ? 'piece-w' : 'piece-b');
        span.textContent = PIECES[board[r][f]];
        sq.appendChild(span);
      }

      // Coordinates
      if (r === 7) {
        const c = document.createElement('span');
        c.className = 'coord coord-file';
        c.textContent = FILES[f];
        sq.appendChild(c);
      }
      if (f === 0) {
        const c = document.createElement('span');
        c.className = 'coord coord-rank';
        c.textContent = 8 - r;
        sq.appendChild(c);
      }

      sq.addEventListener('click', ((rr, ff) => () => handleClick(rr, ff))(r, f));
      boardEl.appendChild(sq);
    }
  }

  // Player cards
  document.getElementById('card-w').className = 'player-card' + (turn === 'w' ? ' active-w' : '');
  document.getElementById('card-b').className = 'player-card' + (turn === 'b' ? ' active-b' : '');

  // Captured pieces
  document.getElementById('cap-w').textContent = capturedW.map(t => PIECES['b' + t] || t).join('');
  document.getElementById('cap-b').textContent = capturedB.map(t => PIECES['w' + t] || t).join('');

  // Status
  let status = '';
  if (gameOver) status = 'Game Over';
  else if (check) status = `${turn === 'w' ? 'White' : 'Black'} is in CHECK! Move out of check.`;
  else status = `${turn === 'w' ? 'White (Player 1)' : 'Black (Player 2)'} to move`;
  document.getElementById('status-bar').textContent = status;
}

// ─── Stars background ─────────────────────────────────────────────────────────

function makeStars() {
  const container = document.getElementById('stars');
  for (let i = 0; i < 130; i++) {
    const s = document.createElement('div');
    s.className = 'star';
    const sz = Math.random() * 2.5 + 0.5;
    s.style.cssText = `width:${sz}px;height:${sz}px;top:${Math.random()*100}%;left:${Math.random()*100}%;opacity:${(Math.random()*0.7+0.1).toFixed(2)};`;
    container.appendChild(s);
  }
}

// ─── Wire up buttons & boot ───────────────────────────────────────────────────

document.getElementById('btn-undo').addEventListener('click', undoMove);
document.getElementById('btn-new').addEventListener('click', newGame);
document.getElementById('go-btn').addEventListener('click', newGame);

makeStars();
newGame();
