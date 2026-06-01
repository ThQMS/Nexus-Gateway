import Fastify from 'fastify';

const serviceName = process.env.SERVICE_NAME ?? 'users-service';
const host = process.env.HOST ?? '0.0.0.0';
const port = Number(process.env.PORT ?? 4001);

const app = Fastify({
  logger: true
});

app.get('/health', () => ({
  status: 'ok',
  service: serviceName,
  timestamp: new Date().toISOString()
}));

const usersResponse = () => ({
  service: serviceName,
  data: [
    {
      id: 'usr_1',
      name: 'Ada Lovelace',
      email: 'ada@example.com'
    },
    {
      id: 'usr_2',
      name: 'Grace Hopper',
      email: 'grace@example.com'
    }
  ]
});

app.get('/', usersResponse);
app.get('/users', usersResponse);

const start = async () => {
  try {
    await app.listen({ host, port });
  } catch (error) {
    app.log.error(error, 'Failed to start users-service mock');
    process.exit(1);
  }
};

void start();
