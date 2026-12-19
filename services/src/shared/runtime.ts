import { Express } from 'express';
import { Server } from 'node:http';
import { hostname } from 'node:os';
import { Stan, connect } from 'node-nats-streaming';

export const mongoOptions = {
  serverSelectionTimeoutMS: 5000, socketTimeoutMS: 10_000, bufferCommands: false,
};

export function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error(`${name} is required`);
  return value;
}

export async function connectBroker(): Promise<Stan> {
  const client = connect(requiredEnv('NATS_CLUSTER_ID'), process.env.NATS_CLIENT_ID ?? hostname(), {
    url: requiredEnv('NATS_URL'),
    connectTimeout: 5000,
    ackTimeout: 5000,
    token: process.env.NATS_TOKEN,
    tls: process.env.NATS_TLS === 'true',
  });
  try {
    await new Promise<void>((resolve, reject) => {
      client.once('connect', resolve);
      client.once('error', reject);
    });
    return client;
  } catch (error) {
    client.close();
    throw error;
  }
}

export async function listenHttp(app: Express, port: number): Promise<Server> {
  const server = app.listen(port);
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  return server;
}

export function shutdownOnSignal(close: () => Promise<void>, broker?: Stan) {
  let stopping = false;
  function stop(exitCode: number) {
    if (stopping) return;
    stopping = true;
    process.exitCode = exitCode;
    const timeout = setTimeout(() => process.exit(1), 20_000);
    timeout.unref();
    void close().catch((error: Error) => {
      console.error({ error: error.name, operation: 'shutdown' });
      process.exitCode = 1;
    }).finally(() => clearTimeout(timeout));
  }
  process.once('SIGINT', () => stop(0));
  process.once('SIGTERM', () => stop(0));
  broker?.once('close', () => stop(1));
  broker?.on('error', (error: Error) => console.error({ error: error.name, operation: 'broker' }));
}

export function closeHttp(server: Server): Promise<void> {
  return new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
