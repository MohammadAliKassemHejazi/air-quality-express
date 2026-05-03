jest.mock('../src/amqplib', () => ({
  connect: jest.fn().mockResolvedValue(undefined),
  createChannel: jest.fn(),
  close: jest.fn(),
}));

const request  = require('supertest');
const amqplib  = require('../src/amqplib');
const { generateAQI, getAQICategory } = require('../src/generator');
const AlertProcessor = require('../src/processor');
const AlertReporter  = require('../src/reporter');
const app = require('../src/server');

let mockChannel;

beforeEach(() => {
  jest.clearAllMocks();
  mockChannel = { sendToQueue: jest.fn(), consume: jest.fn(), ack: jest.fn() };
  amqplib.createChannel.mockResolvedValue(mockChannel);
});

afterEach(() => jest.useRealTimers());

describe('Sending and receiving messages', () => {
  test('generator publishes a reading to airQualityQueue every 3 seconds', async () => {
    jest.useFakeTimers();
    await require('../src/generator').startGenerator();
    jest.advanceTimersByTime(3000);

    expect(mockChannel.sendToQueue).toHaveBeenCalledWith('airQualityQueue', expect.any(Buffer));
    const msg = JSON.parse(mockChannel.sendToQueue.mock.calls[0][1].toString());
    expect(msg.aqi).toBeGreaterThanOrEqual(0);
    expect(msg.aqi).toBeLessThanOrEqual(300);
    expect(msg.category).toBeDefined();
  });

  test('processor subscribes to airQualityQueue', async () => {
    mockChannel.consume.mockImplementation(() => {});
    await new AlertProcessor().start();
    expect(mockChannel.consume).toHaveBeenCalledWith('airQualityQueue', expect.any(Function));
  });

  test('reporter subscribes to airQualityAlertQueue', async () => {
    mockChannel.consume.mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    await new AlertReporter().start();
    expect(mockChannel.consume).toHaveBeenCalledWith('airQualityAlertQueue', expect.any(Function));
    console.log.mockRestore();
  });

  test('each message is acknowledged after it is processed', async () => {
    let cb;
    mockChannel.consume.mockImplementation((q, fn) => { cb = fn; });
    await new AlertProcessor().start();

    const msg = { content: Buffer.from(JSON.stringify({ aqi: 80, timestamp: new Date().toISOString() })) };
    cb(msg);
    expect(mockChannel.ack).toHaveBeenCalledWith(msg);
  });
});

describe('Poor air quality identification', () => {
  test('AQI values map to the correct category', () => {
    expect(getAQICategory(25).label).toBe('Good');
    expect(getAQICategory(75).label).toBe('Moderate');
    expect(getAQICategory(125).label).toBe('Unhealthy for Sensitive Groups');
    expect(getAQICategory(175).label).toBe('Unhealthy');
    expect(getAQICategory(250).label).toBe('Very Unhealthy / Hazardous');
  });

  test('AQI 150 is not poor, AQI 151 is', () => {
    const p = new AlertProcessor();
    p.processReading(150);
    expect(p.consecutiveCount).toBe(0);
    p.processReading(151);
    expect(p.consecutiveCount).toBe(1);
  });

  test('generated AQI is always an integer between 0 and 300', () => {
    for (let i = 0; i < 50; i++) {
      const v = generateAQI();
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(300);
    }
  });
});

describe('Alert accumulation and dispatch', () => {
  let processor;
  beforeEach(() => { processor = new AlertProcessor(); });

  test('one high reading does not trigger an alert', () => {
    expect(processor.processReading(180).alert).toBe(false);
    expect(processor.consecutiveCount).toBe(1);
  });

  test('two consecutive high readings trigger an alert', () => {
    processor.processReading(180);
    const result = processor.processReading(200);
    expect(result.alert).toBe(true);
    expect(result.count).toBe(2);
  });

  test('a low reading between two highs resets the counter', () => {
    processor.processReading(180);
    processor.processReading(50);   // resets
    processor.processReading(160);
    expect(processor.consecutiveCount).toBe(1); // fresh count, no alert yet
  });

  test('counter resets after an alert so the cycle can repeat', () => {
    processor.processReading(180);
    processor.processReading(200); // alert fires
    expect(processor.consecutiveCount).toBe(0);
  });

  test('alert is published to airQualityAlertQueue with the right payload', async () => {
    let cb;
    mockChannel.consume.mockImplementation((q, fn) => { cb = fn; });
    await processor.start();

    const mkMsg = (aqi) => ({ content: Buffer.from(JSON.stringify({ aqi, timestamp: new Date().toISOString() })) });
    cb(mkMsg(180));
    cb(mkMsg(200));

    expect(mockChannel.sendToQueue).toHaveBeenCalledWith('airQualityAlertQueue', expect.any(Buffer));
    const payload = JSON.parse(mockChannel.sendToQueue.mock.calls[0][1].toString());
    expect(payload.consecutiveCount).toBe(2);
    expect(payload.message).toContain('Poor air quality');
  });

  test('full flow: 2 high readings reach the reporter and print the alert', async () => {
    const reporter = new AlertReporter();
    jest.spyOn(console, 'log').mockImplementation(() => {});

    let processorCb, reporterCb;
    mockChannel.consume.mockImplementation((queue, fn) => {
      if (queue === 'airQualityQueue')      processorCb = fn;
      if (queue === 'airQualityAlertQueue') reporterCb  = fn;
    });

    await processor.start();
    await reporter.start();

    const high = { content: Buffer.from(JSON.stringify({ aqi: 200, timestamp: new Date().toISOString() })) };
    processorCb(high);
    processorCb(high);
    reporterCb({ content: mockChannel.sendToQueue.mock.calls[0][1] });

    expect(reporter.alertCount).toBe(1);
    expect(console.log.mock.calls.flat().join('')).toContain('Air quality alert: 2 consecutive readings above 150 AQI');
    console.log.mockRestore();
  });
});
