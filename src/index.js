import express from "express";
import "dotenv/config";
import cors from "cors";
import cookieParser from "cookie-parser";
import { serve } from "inngest/express";
import { inngest, functions } from "./inngest/index.js";
import authRouter from "./routes/auth.js";
import githubRouter from "./routes/github.js";
import reposRouter from "./routes/repos.js";
import webhooksRouter from "./routes/webhooks.js";

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(
    cors({
        origin: process.env.FRONTEND_URL || "http://localhost:5173",
        credentials: true,
    })
);
app.use(cookieParser());

// Mount webhooks before express.json() so HMAC verification receives raw request bytes.
app.use("/api/webhooks", webhooksRouter);
app.use(express.json());

app.use("/api/inngest", serve({ client: inngest, functions }));
app.use("/api/auth", authRouter);
app.use("/api/github", githubRouter);
app.use("/api/repos", reposRouter);

app.get("/", (req, res) => {
    res.send("Hello World!");
});

app.use((err, req, res, next) => {
    console.error(err);
    const status = err.status || 500;
    return res.status(status).json({
        error: err.message || "Internal Server Error",
    });
});

app.listen(port, () => {
    console.log(`Server is running on PORT ${port}`);
});
