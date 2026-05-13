import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

async function startServer() {
  const app = express();
  const PORT = 3000;
  const db = await getDb();

  app.use(express.json());

  // --- AUTH ROUTES ---

  // Register
  app.post('/api/auth/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password required' });

    try {
      const existingUser = await db.get('SELECT * FROM users WHERE username = ?', [username]);
      if (existingUser) return res.status(400).json({ error: 'Username already exists' });

      const hashedPassword = await bcrypt.hash(password, 10);
      const userId = uuidv4();
      await db.run(
        'INSERT INTO users (id, username, password, role) VALUES (?, ?, ?, ?)',
        [userId, username, hashedPassword, 'user']
      );

      const token = jwt.sign({ id: userId, username, role: 'user' }, JWT_SECRET);
      res.json({ token, user: { id: userId, username, role: 'user' } });
    } catch (err) {
      res.status(500).json({ error: 'Registration failed' });
    }
  });

  // Login
  app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    try {
      const user = await db.get('SELECT * FROM users WHERE username = ?', [username]);
      if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const token = jwt.sign({ id: user.id, username, role: user.role }, JWT_SECRET);
      res.json({ token, user: { id: user.id, username, role: user.role } });
    } catch (err) {
      res.status(500).json({ error: 'Login failed' });
    }
  });

  // Guest Login
  app.post('/api/auth/guest', async (req, res) => {
    const userId = `guest-${uuidv4()}`;
    const username = `Guest-${userId.slice(-6)}`;
    
    try {
      await db.run(
        'INSERT INTO users (id, username, is_guest) VALUES (?, ?, ?)',
        [userId, username, 1]
      );

      const token = jwt.sign({ id: userId, username, role: 'user', isGuest: true }, JWT_SECRET);
      res.json({ token, user: { id: userId, username, role: 'user', isGuest: true } });
    } catch (err) {
      res.status(500).json({ error: 'Guest login failed' });
    }
  });

  // --- QUESTION ROUTES ---

  // Get all questions (for admin)
  app.get('/api/questions', async (req, res) => {
    try {
      const questions = await db.all('SELECT * FROM questions');
      res.json(questions.map(q => ({ ...q, options: JSON.parse(q.options) })));
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch questions' });
    }
  });

  // Get questions by category (for quiz)
  app.get('/api/questions/:categoryId', async (req, res) => {
    const { categoryId } = req.params;
    try {
      const questions = await db.all('SELECT * FROM questions WHERE category_id = ?', [categoryId]);
      res.json(questions.map(q => ({ ...q, options: JSON.parse(q.options) })));
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch questions' });
    }
  });

  // Add question (admin only)
  app.post('/api/questions', async (req, res) => {
    const { category_id, question, options, correct_answer } = req.body;
    try {
      await db.run(
        'INSERT INTO questions (category_id, question, options, correct_answer) VALUES (?, ?, ?, ?)',
        [category_id, question, JSON.stringify(options), correct_answer]
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to add question' });
    }
  });

  // Delete question (admin only)
  app.delete('/api/questions/:id', async (req, res) => {
    const { id } = req.params;
    try {
      await db.run('DELETE FROM questions WHERE id = ?', [id]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to delete question' });
    }
  });

  // --- SCORE ROUTES ---

  // Save score
  app.post('/api/scores', async (req, res) => {
    const { user_id, username, category_id, score, total_questions } = req.body;
    try {
      await db.run(
        'INSERT INTO scores (user_id, username, category_id, score, total_questions) VALUES (?, ?, ?, ?, ?)',
        [user_id, username, category_id, score, total_questions]
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to save score' });
    }
  });

  // Get leaderboard
  app.get('/api/leaderboard', async (req, res) => {
    try {
      const scores = await db.all('SELECT * FROM scores ORDER BY score DESC LIMIT 10');
      res.json(scores);
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
  });

  // --- VITE MIDDLEWARE ---

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
