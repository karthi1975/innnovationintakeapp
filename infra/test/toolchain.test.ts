import { App, Stack } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Table, AttributeType } from 'aws-cdk-lib/aws-dynamodb';
import { describe, expect, it } from 'vitest';

describe('infra toolchain', () => {
  it('synthesises a template with CDK assertions', () => {
    const stack = new Stack(new App(), 'Probe');
    new Table(stack, 'T', { partitionKey: { name: 'pk', type: AttributeType.STRING } });
    Template.fromStack(stack).resourceCountIs('AWS::DynamoDB::Table', 1);
    expect(true).toBe(true);
  });
});
