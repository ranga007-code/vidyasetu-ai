import { io, type Socket } from "socket.io-client";
import { getAuthToken } from "./api";

export function connectClassroomSocket(): Socket {
  const token = getAuthToken();
  return io(window.location.origin, {
    path: "/socket.io",
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 6000,
    auth: { token },
  });
}
