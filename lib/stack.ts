import * as path from 'node:path';
import { Duration, RemovalPolicy, Stack, StackProps, CfnOutput } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { HttpApi } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { AttributeType, BillingMode, Table } from 'aws-cdk-lib/aws-dynamodb';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { CfnBudget } from 'aws-cdk-lib/aws-budgets';

const TOKEN_PARAM = '/pr-controller/token';

export interface PrControllerStackProps extends StackProps {
  alertEmail: string;
}

export class PrControllerStack extends Stack {
  constructor(scope: Construct, id: string, props: PrControllerStackProps) {
    super(scope, id, props);
    const ctx = (key: string) => this.node.getContext(key);

    // Tu historial: sobrevive a cdk destroy y a borrados accidentales.
    const table = new Table(this, 'Sets', {
      partitionKey: { name: 'PK', type: AttributeType.STRING },
      sortKey: { name: 'SK', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const fn = new NodejsFunction(this, 'Api', {
      entry: path.join(__dirname, '../src/handler.ts'),
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(10),
      environment: {
        TABLE_NAME: table.tableName,
        TOKEN_PARAM,
        TIME_ZONE: ctx('timeZone'),
      },
      logGroup: new LogGroup(this, 'ApiLogs', {
        retention: RetentionDays.TWO_WEEKS,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    table.grantReadWriteData(fn);
    // El token lo creas tú con la CLI (SecureString); aquí solo se da permiso de lectura.
    StringParameter.fromSecureStringParameterAttributes(this, 'Token', {
      parameterName: TOKEN_PARAM,
    }).grantRead(fn);

    // shortcut: sin concurrencia reservada porque la cuenta tiene límite 10; el throttling del API es el freno.
    const api = new HttpApi(this, 'Http', {
      createDefaultStage: false,
      defaultIntegration: new HttpLambdaIntegration('Lambda', fn),
    });
    const stage = api.addStage('Stage', {
      stageName: '$default',
      autoDeploy: true,
      throttle: { rateLimit: 5, burstLimit: 10 },
    });

    new CfnBudget(this, 'Budget', {
      budget: {
        budgetName: 'pr-controller-monthly',
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: ctx('monthlyBudgetUsd'), unit: 'USD' },
        // Sin créditos: mide el consumo real aunque los créditos lo paguen.
        costTypes: { includeCredit: false, includeRefund: false },
      },
      notificationsWithSubscribers: [
        { type: 'ACTUAL', threshold: 80 },
        { type: 'FORECASTED', threshold: 100 },
      ].map(({ type, threshold }) => ({
        notification: {
          notificationType: type,
          comparisonOperator: 'GREATER_THAN',
          threshold,
          thresholdType: 'PERCENTAGE',
        },
        subscribers: [{ subscriptionType: 'EMAIL', address: props.alertEmail }],
      })),
    });

    new CfnOutput(this, 'ApiUrl', { value: stage.url });
  }
}
