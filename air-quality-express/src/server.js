const express = require("express");
const { connect } = require("./amqplib");
const { startGenerator } = require("./generator");
const AlertProcessor = require("./processor");
const AlertReporter = require("./reporter");

const PORT = process.env.PORT || 3000;

const app = express();

app.get("/health", (req, res) => res.json({ status: "ok" }));

if (require.main === module) {
  async function start() {
    await connect();

    const processor = new AlertProcessor();
    const reporter = new AlertReporter();

    await startGenerator();
    await processor.start();
    await reporter.start();

    app.listen(PORT, () => {
      console.log(`\nAir Quality Monitor running on port ${PORT}`);
      console.log("Threshold: AQI > 150, alert after 2 consecutive readings\n");
    });

    process.on("SIGINT", () => {
      console.log("\n\x1b[33mShutting down...\x1b[0m");
      process.exit(0);
    });
  }

  start().catch((err) => {
    console.error("\x1b[31mFailed to start:", err.message, "\x1b[0m");

    process.exit(1);
  });
}

module.exports = app;
