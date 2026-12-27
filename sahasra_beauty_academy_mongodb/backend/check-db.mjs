import "dotenv/config";
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri || /YOUR_USER|YOUR_PASSWORD|YOUR_CLUSTER|<db_password>/.test(uri)) {
  console.error("Configure MONGODB_URI in backend/.env first.");
  process.exitCode=1;
} else {
  let client;
  try {
    client = new MongoClient(uri, {serverSelectionTimeoutMS:10000, connectTimeoutMS:10000, maxPoolSize:1});
    await client.connect();
    await client.db("admin").command({ping:1});
    console.log("MongoDB connection successful!");
    console.log("Configured application database:", process.env.MONGODB_DB || "sahasra_beauty");
    console.log("This test does not create or modify any data.");
  } catch (error) {
    // Never print the full error or connection string.
    console.error("MongoDB connection failed:", error.name || "ConnectionError");
    console.error("Check the database username/password, encoded URI, and Atlas IP access list.");
    process.exitCode=1;
  } finally {
    if(client) await client.close();
  }
}
