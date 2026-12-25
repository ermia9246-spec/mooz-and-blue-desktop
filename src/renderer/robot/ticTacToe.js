/**
 * Tic-Tac-Toe engine rendered directly on Mooz's face display.
 * Player plays 'X' (cyan/blue), Mooz plays 'O' (bright yellow).
 */

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const POSITION_PATTERNS = [
  { idx: 0, re: /(^1$|top\s*left)/i },
  { idx: 1, re: /(^2$|top\s*center|top\s*middle)/i },
  { idx: 2, re: /(^3$|top\s*right)/i },
  { idx: 3, re: /(^4$|middle\s*left)/i },
  { idx: 4, re: /(^5$|center|middle)/i },
  { idx: 5, re: /(^6$|middle\s*right)/i },
  { idx: 6, re: /(^7$|bottom\s*left)/i },
  { idx: 7, re: /(^8$|bottom\s*center|bottom\s*middle)/i },
  { idx: 8, re: /(^9$|bottom\s*right)/i },
];

const WORD_MAP = {
  one: 0, two: 1, three: 2, four: 3, five: 4, six: 5, seven: 6, eight: 7, nine: 8,
};

export function parseTicTacToeMove(rawText) {
  const norm = String(rawText || '').toLowerCase().replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (WORD_MAP[norm] !== undefined) return WORD_MAP[norm];
  for (const p of POSITION_PATTERNS) {
    if (p.re.test(norm)) return p.idx;
  }
  const numMatch = norm.match(/\b([1-9])\b/);
  if (numMatch) return Number(numMatch[1]) - 1;
  for (const w of norm.split(' ')) {
    if (WORD_MAP[w] !== undefined) return WORD_MAP[w];
  }
  return -1;
}

function findWinner(board) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  return null;
}

export class TicTacToeGame {
  constructor() {
    this.active = false;
    this.board = Array(9).fill('');
    this.winner = null;
    this.winLine = null;
    this.isDraw = false;
  }

  start() {
    this.active = true;
    this.board = Array(9).fill('');
    this.winner = null;
    this.winLine = null;
    this.isDraw = false;
    return this.getSnapshot('Your turn! (1-9)');
  }

  stop() {
    this.active = false;
  }

  getSnapshot(status = '') {
    return {
      active: this.active,
      board: [...this.board],
      winner: this.winner,
      winLine: this.winLine ? [...this.winLine] : null,
      isDraw: this.isDraw,
      status,
    };
  }

  _pickBotMove() {
    const empty = [];
    for (let i = 0; i < 9; i++) if (!this.board[i]) empty.push(i);
    if (!empty.length) return -1;

    for (const i of empty) {
      this.board[i] = 'O';
      const w = findWinner(this.board);
      this.board[i] = '';
      if (w && w.winner === 'O') return i;
    }
    if (Math.random() < 0.85) {
      for (const i of empty) {
        this.board[i] = 'X';
        const w = findWinner(this.board);
        this.board[i] = '';
        if (w && w.winner === 'X') return i;
      }
    }
    if (!this.board[4] && Math.random() < 0.8) return 4;
    const corners = [0, 2, 6, 8].filter((i) => !this.board[i]);
    if (corners.length && Math.random() < 0.7) {
      return corners[Math.floor(Math.random() * corners.length)];
    }
    return empty[Math.floor(Math.random() * empty.length)];
  }

  playUserMove(index) {
    if (!this.active) return { ok: false, message: 'No Tic-Tac-Toe game is active.' };
    if (index < 0 || index > 8 || this.board[index]) {
      return { ok: false, message: 'That square is taken or invalid! Pick an empty number from 1 to 9.' };
    }
    this.board[index] = 'X';

    const afterUser = findWinner(this.board);
    if (afterUser) {
      this.winner = 'X';
      this.winLine = afterUser.line;
      this.active = false;
      return {
        ok: true,
        finished: true,
        outcome: 'win',
        snapshot: this.getSnapshot('You win! 🎉'),
        message: 'Awesome! You won! Say "tic tac toe" to play again.',
      };
    }

    if (this.board.every(Boolean)) {
      this.isDraw = true;
      this.active = false;
      return {
        ok: true,
        finished: true,
        outcome: 'draw',
        snapshot: this.getSnapshot("It's a draw!"),
        message: "It's a draw! Fun game — rematch?",
      };
    }

    const botIdx = this._pickBotMove();
    if (botIdx >= 0) this.board[botIdx] = 'O';

    const afterBot = findWinner(this.board);
    if (afterBot) {
      this.winner = 'O';
      this.winLine = afterBot.line;
      this.active = false;
      return {
        ok: true,
        finished: true,
        outcome: 'lose',
        snapshot: this.getSnapshot('Mooz wins! 😎'),
        message: `I picked square ${botIdx + 1} and won! Want a rematch?`,
      };
    }

    if (this.board.every(Boolean)) {
      this.isDraw = true;
      this.active = false;
      return {
        ok: true,
        finished: true,
        outcome: 'draw',
        snapshot: this.getSnapshot("It's a draw!"),
        message: `I picked square ${botIdx + 1} — draw!`,
      };
    }

    return {
      ok: true,
      finished: false,
      outcome: 'continue',
      botMove: botIdx + 1,
      snapshot: this.getSnapshot('Your turn! (1-9)'),
      message: `I picked square ${botIdx + 1}. Your turn!`,
    };
  }
}
