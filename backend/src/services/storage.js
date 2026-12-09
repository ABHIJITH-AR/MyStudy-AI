import { Readable } from 'node:stream';
import mongoose from 'mongoose';

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' });

export const uploadBuffer = ({ buffer, filename, mime, metadata = {} }) =>
  new Promise((resolve, reject) => {
    const stream = bucket().openUploadStream(filename, { metadata: { ...metadata, mime } });
    stream.on('error', reject);
    stream.on('finish', () => resolve(stream.id));
    stream.end(buffer);
  });

export const openDownloadStream = (fileId) => bucket().openDownloadStream(new mongoose.Types.ObjectId(fileId));

export const readBuffer = async (fileId) => {
  const stream = openDownloadStream(fileId);
  const chunks = [];
  return new Promise((resolve, reject) => {
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  });
};

export const deleteFile = async (fileId) => {
  try {
    await bucket().delete(new mongoose.Types.ObjectId(fileId));
  } catch {
    // already gone
  }
};

export const pipeFile = (fileId, res, { mime, filename, inline = false } = {}) => {
  if (mime) res.setHeader('Content-Type', mime);
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${String(filename || 'file').replace(/"/g, '')}"`
  );
  const stream = openDownloadStream(fileId);
  stream.on('error', () => {
    if (!res.headersSent) res.status(404).end();
  });
  stream.pipe(res);
};

export const bufferToStream = (buffer) => Readable.from(buffer);
