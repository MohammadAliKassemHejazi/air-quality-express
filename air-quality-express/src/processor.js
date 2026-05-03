const { createChannel } = require('./amqplib');

class AlertProcessor {
  constructor() {
    this.consecutiveCount = 0;
  }

  processReading(aqi) {

    if (aqi > 150) {
      this.consecutiveCount++;
      if (this.consecutiveCount >= 2) {
        const count = this.consecutiveCount;
        this.consecutiveCount = 0;
        return { alert: true, count };
      }
    } else {
      this.consecutiveCount = 0;
    }
    return { alert: false };

  }

  async start() {

    const channel = await createChannel();

    channel.consume('airQualityQueue', (msg) => {
      if (!msg) return;
      const reading = JSON.parse(msg.content.toString());
      channel.ack(msg);

      const result = this.processReading(reading.aqi);
      if (result.alert) {
        const alert = {
          message: 'Poor air quality levels detected',
          consecutiveCount: result.count,
          timestamp: new Date().toISOString(),
        };
        channel.sendToQueue('airQualityAlertQueue', Buffer.from(JSON.stringify(alert)));
      }
    });
  }
  
}

module.exports = AlertProcessor;
