// server/utils/s3.js
const AWS = require("aws-sdk");
const s3 = new AWS.S3({ region: process.env.S3_REGION });
async function uploadBufferToS3(buffer, key, mimetype) {
  const params = {
    Bucket: process.env.S3_BUCKET_NAME,
    Key: key,
    Body: buffer,
    ContentType: mimetype,
    ACL: "private", // or public-read if you prefer
  };
  const res = await s3.upload(params).promise();
  return res.Location; // URL
}
module.exports = { uploadBufferToS3 };
