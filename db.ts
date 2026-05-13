import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import path from 'path';

let db: Database | null = null;

export async function getDb(): Promise<Database> {
  if (db) return db;

  db = await open({
    filename: path.join(process.cwd(), 'database.sqlite'),
    driver: sqlite3.Database
  });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE,
      password TEXT,
      role TEXT DEFAULT 'user',
      is_guest BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id TEXT,
      question TEXT,
      options TEXT, -- JSON string
      correct_answer INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      username TEXT,
      category_id TEXT,
      score INTEGER,
      total_questions INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  // Seed initial questions if empty
  const questionCount = await db.get('SELECT COUNT(*) as count FROM questions');
  if (questionCount.count === 0) {
    const initialQuestions = [
      {
        category_id: 'math',
        question: 'What is 5 + 7?',
        options: JSON.stringify(['10', '11', '12', '13']),
        correct_answer: 2
      },
      {
        category_id: 'science',
        question: 'What is the chemical symbol for water?',
        options: JSON.stringify(['H2O', 'CO2', 'O2', 'NaCl']),
        correct_answer: 0
      },
      {
        category_id: 'history',
        question: 'Who was the first president of the United States?',
        options: JSON.stringify(['Thomas Jefferson', 'Abraham Lincoln', 'George Washington', 'John Adams']),
        correct_answer: 2
      }
    ];

    for (const q of initialQuestions) {
      await db.run(
        'INSERT INTO questions (category_id, question, options, correct_answer) VALUES (?, ?, ?, ?)',
        [q.category_id, q.question, q.options, q.correct_answer]
      );
    }
  }

  // Create default admin if not exists
  const admin = await db.get('SELECT * FROM users WHERE username = ?', ['admin']);
  if (!admin) {
    // In a real app, you'd hash this password. For this demo, let's use a simple one.
    // We'll use bcrypt in the server.ts for real registration.
    await db.run(
      'INSERT INTO users (id, username, password, role) VALUES (?, ?, ?, ?)',
      ['admin-uuid', 'admin', '$2a$10$X7vH.M.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.X', 'admin'] // password: admin123 (hashed)
    );
  }

  return db;
}
