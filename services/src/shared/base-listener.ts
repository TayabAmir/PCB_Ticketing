import { Message, Stan } from 'node-nats-streaming';
import { Subjects } from './subjects';

interface Event {
  subject: Subjects;
  data: object;
}

export abstract class Listener<T extends Event> {
  abstract subject: T['subject'];
  abstract queueGroupName: string;
  abstract isValid(data: unknown): data is T['data'];
  abstract onMessage(data: T['data']): Promise<void>;

  constructor(
    private readonly client: Stan,
    private readonly recordRejected: (subject: Subjects, sequence: number) => Promise<void>,
  ) {}

  listen(): Promise<void> {
    const options = this.client.subscriptionOptions()
      .setDeliverAllAvailable()
      .setManualAckMode(true)
      .setAckWait(30_000)
      .setMaxInFlight(32)
      .setDurableName(this.queueGroupName);
    const subscription = this.client.subscribe(this.subject, this.queueGroupName, options);
    subscription.on('message', (message: Message) => { void this.process(message); });
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('STAN subscription timed out')), 10_000);
      subscription.once('ready', () => {
        clearTimeout(timeout);
        resolve();
      });
      subscription.on('error', (error: Error) => {
        clearTimeout(timeout);
        console.error({ subject: this.subject, error: error.name, operation: 'subscribe' });
        reject(error);
      });
    });
  }

  private async process(message: Message) {
    let data: unknown;
    try {
      data = JSON.parse(message.getData().toString());
    } catch {
      data = undefined;
    }
    try {
      if (this.isValid(data)) await this.onMessage(data);
      else await this.recordRejected(this.subject, message.getSequence());
      message.ack();
    } catch (error) {
      console.error({
        subject: this.subject, sequence: message.getSequence(),
        error: error instanceof Error ? error.name : 'UnknownError',
        operation: 'process event',
      });
    }
  }
}
