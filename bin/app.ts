import { App } from 'aws-cdk-lib';
import { PrControllerStack } from '../lib/stack';

process.loadEnvFile(); // lee .env (no se sube al repo; ver .env.example)

const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} en .env (ver .env.example)`);
  return value;
};

const app = new App();
new PrControllerStack(app, 'PrController', {
  env: { account: required('AWS_ACCOUNT_ID'), region: 'us-east-1' },
  alertEmail: required('ALERT_EMAIL'),
});
