const amqp = require('amqplib');

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://localhost';
const QUEUES = ['airQualityQueue', 'airQualityAlertQueue'];

let connection = null;

async function connect(retries = 10, delay = 3000) {
  for (let i = 0; i < retries; i++) {
    try {
      connection = await amqp.connect(RABBITMQ_URL);
      console.log('\x1b[32m[RabbitMQ] Connected\x1b[0m');
      return;
    } catch {
      if (i + 1 < retries) {
        console.log(`\x1b[33m[RabbitMQ] Waiting for broker... (${i + 1}/${retries})\x1b[0m`);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  throw new Error('Could not connect to RabbitMQ');
}

async function createChannel() {
  if (!connection) throw new Error('Not connected');
  const channel = await connection.createChannel();
  for (const name of QUEUES) {
    await channel.assertQueue(name, { durable: false });
  }
  return channel;
}

async function close() {
  if (connection) await connection.close();
}

module.exports = { connect, createChannel, close };
