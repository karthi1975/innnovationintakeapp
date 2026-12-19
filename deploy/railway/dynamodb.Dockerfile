# The test database for the hosted site: DynamoDB Local with a Railway volume mounted at /home/dynamodblocal/data.
# Keep this tag identical to docker-compose.local.yml and the CI `contracts-dynamodb` service container.
FROM amazon/dynamodb-local:3.3.2

# As in docker-compose.local.yml: root, so it can write to the mounted volume.
USER root

CMD ["-jar", "DynamoDBLocal.jar", "-sharedDb", "-dbPath", "/home/dynamodblocal/data"]
