const { createChannel } = require("./amqplib");

class AlertReporter {
  constructor() {
    this.alertCount = 0;
  }

  report(alert) {
    this.alertCount++;

    const time = new Date(alert.timestamp).toLocaleTimeString();
    console.log(
      `\n\x1b[1m\x1b[31m[ALERT #${this.alertCount}] Air quality alert: 2 consecutive readings above 150 AQI (${time})\x1b[0m\n`,
    );
  }

  async start() {
    const channel = await createChannel();

    channel.consume("airQualityAlertQueue", (msg) => {
      if (!msg) return;
      const alert = JSON.parse(msg.content.toString());
      channel.ack(msg);
      this.report(alert);
    });
  }
}

module.exports = AlertReporter;
