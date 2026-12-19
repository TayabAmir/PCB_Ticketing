import { Stan } from 'node-nats-streaming';
import { Subjects } from './subjects';

interface Event {
  subject: Subjects;
  data: object;
}

export function publishEvent(client: Stan, subject: Subjects, data: object): Promise<void> {
  return new Promise((resolve, reject) => {
    client.publish(subject, JSON.stringify(data), error => error ? reject(error) : resolve());
  });
}

export abstract class Publisher<T extends Event> {
  abstract subject: T['subject'];

  constructor(private readonly client: Stan) {}

  publish(data: T['data']): Promise<void> {
    return publishEvent(this.client, this.subject, data);
  }
}
