import "dotenv/config";
import cors from "cors";
import express from "express";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestLogger } from "./middleware/requestLogger.js";
import aiRoutes from "./routes/ai.js";
import authRoutes from "./routes/auth.js";
import projectRoutes from "./routes/projects.js";
import reportRoutes from "./routes/reports.js";
import taskRoutes from "./routes/tasks.js";
import teamRoutes from "./routes/teams.js";
import userRoutes from "./routes/users.js";
import { logInfo } from "./utils/logger.js";

const app = express();
const port = Number(process.env.PORT) || 4000;

const configuredOrigins = (
  process.env.CORS_ORIGIN || "http://localhost:5173,http://127.0.0.1:5173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: configuredOrigins,
    exposedHeaders: ["x-request-id"],
  })
);
app.use(requestLogger);
app.use(express.json());

/**
 * Health check endpoint verifying the backend service is responsive.
 */
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "backend",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/users", userRoutes);
app.use("/api/reports", reportRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(port, () => {
  logInfo("server_started", {
    port,
    url: `http://localhost:${port}`,
  });
});
