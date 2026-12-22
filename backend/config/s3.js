import { S3Client } from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";

const s3 = new S3Client({
  region: process.env.AWS_REGION || "ap-south-1",
  requestHandler: new NodeHttpHandler({
    connectionTimeout: 5000,
    socketTimeout: 60000,
    maxSockets: 100,
  }),
});

export default s3;