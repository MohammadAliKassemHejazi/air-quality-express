const { createChannel } = require('./amqplib');

const AQI_CATEGORIES = [
  { max: 50,  label: 'Good',                           color: '\x1b[32m' },
  { max: 100, label: 'Moderate',                       color: '\x1b[33m' },
  { max: 150, label: 'Unhealthy for Sensitive Groups', color: '\x1b[93m' },
  { max: 200, label: 'Unhealthy',                      color: '\x1b[31m' },
  { max: 300, label: 'Very Unhealthy / Hazardous',     color: '\x1b[35m' },
];

function generateAQI() {

  return Math.floor(Math.random() * 301);

}

function getAQICategory(aqi) {

  return AQI_CATEGORIES.find((c) => aqi <= c.max) || AQI_CATEGORIES[AQI_CATEGORIES.length - 1];

}

async function startGenerator() {

  const channel = await createChannel();

  setInterval(() => {
    const aqi = generateAQI();
    const cat = getAQICategory(aqi);
    const reading = { aqi, category: cat.label, timestamp: new Date().toISOString() };

    channel.sendToQueue('airQualityQueue', Buffer.from(JSON.stringify(reading)));
    console.log(`${cat.color}[READING]  AQI: ${String(aqi).padStart(3)}  |  ${cat.label}\x1b[0m`);
  }, 3000);
  
}

module.exports = { startGenerator, generateAQI, getAQICategory };
