import { io } from "socket.io-client";

const URL = import.meta.env.VITE_SOCKET_URL || "https://richdrop.online";
const socket = io(URL, { withCredentials: true });

export function joinUserRoom(userId) {
  if (userId) {
    socket.emit("joinUserRoom", userId);
  }
}

socket.on("order:updated", (order) => {
  alert(`Order #${order._id} updated: ${order.status}`);
});

socket.on("payment:updated", (p) => {
  alert(`Payment for Order ${p.orderId} is now ${p.status}`);
});

export default socket;
