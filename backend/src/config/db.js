import mongoose from 'mongoose';
import { env } from './env.js';

export const connectDB = async (uri = env.MONGODB_URI) => {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  // eslint-disable-next-line no-console
  console.log(`[db] Connected to ${mongoose.connection.name}`);
  return mongoose.connection;
};

export const disconnectDB = async () => {
  await mongoose.disconnect();
};
