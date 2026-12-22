// Network_chat.js - Transporte y recepción P2P del chat desacoplado de Network_game.js
window.NetworkChat = {
    sendMessage(senderName, text, targetPeerId = null) {
        const cleanSender = String(senderName || "Jugador").trim().slice(0, 40) || "Jugador";
        const cleanText = String(text || "").trim().slice(0, 500);
        if (!cleanText) return false;

        if (!window.Network || !window.Network.isConnected || typeof window.Network.enviarDatos !== "function") {
            return false;
        }

        const senderId = window.Network.myPeerId || null;

        window.Network.enviarDatos({
            type: "CHAT_MESSAGE",
            senderId,
            peerId: senderId,
            sender: cleanSender,
            text: cleanText,
            timestamp: Date.now()
        }, targetPeerId);

        return true;
    }
};

// Retorna true si el paquete pertenece al chat y ya fue procesado
window.handleNetworkChatData = function(data) {
    if (!data || data.type !== "CHAT_MESSAGE") return false;

    const myId = window.Network && window.Network.myPeerId;
    const remoteId = data.peerId || data.senderId;
    if (myId && remoteId && remoteId === myId) {
        return true;
    }

    const sender = typeof data.sender === "string" ? data.sender : "Jugador";
    const text = typeof data.text === "string" ? data.text : "";

    if (typeof window.receiveNetworkChatMessage === "function") {
        window.receiveNetworkChatMessage(sender, text);
    }

    return true;
};
