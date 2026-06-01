import Fastify from 'fastify';

const serviceName = process.env.SERVICE_NAME ?? 'public-service';
const host = process.env.HOST ?? '0.0.0.0';
const port = Number(process.env.PORT ?? 4002);

const app = Fastify({
  logger: true
});

app.get('/health', () => ({
  status: 'ok',
  service: serviceName,
  timestamp: new Date().toISOString()
}));

const publicResponse = () => ({
  service: serviceName,
  data: {
    message: 'Public mock endpoint',
    available: true
  }
});

app.get('/', publicResponse);
app.get('/public', publicResponse);

const start = async () => {
  try {
    await app.listen({ host, port });
  } catch (error) {
    app.log.error(error, 'Failed to start public-service mock');
    process.exit(1);
  }
};

void start();
