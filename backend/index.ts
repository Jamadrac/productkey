import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import userRouter from './User/router';
import licenseRouter from './Licenses/router';
import paymentRouter from './Payment/router';

dotenv.config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/user', userRouter);
app.use('/api/licenses', licenseRouter);
app.use('/api/payment', paymentRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server is running' });
});

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Something went wrong!' });
});

// Vercel uses the exported Express app as a serverless function. Keep the
// local listener for development only.
if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

export default app;
