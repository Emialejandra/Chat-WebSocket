const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "public")));

const usuarios = new Map();

app.get("/health", (req, res) => {
  res.json({ ok: true, message: "Servidor funcionando" });
});

io.on("connection", (socket) => {
  console.log("Usuario conectado:", socket.id);

  socket.on("registrarUsuario", (nombre) => {
    // Por defecto todos entran a la sala 'general' al registrarse
    const salaInicial = "general";
    
    const usuario = {
      id: socket.id,
      nombre: nombre || "Anónimo",
      sala: salaInicial
    };

    usuarios.set(socket.id, usuario);
    socket.join(salaInicial); // El socket se une físicamente a la sala

    io.emit("usuariosActualizados", Array.from(usuarios.values()));
    
    // Notificar solo a los miembros de esa sala
    io.to(salaInicial).emit("mensajeSistema", `${usuario.nombre} se conectó a la sala ${salaInicial}`);
  });

  // Evento para cambiar de sala
  socket.on("cambiarSala", (nuevaSala) => {
    const usuario = usuarios.get(socket.id);
    if (!usuario) return;

    const salaAnterior = usuario.sala;
    
    // Salir de la sala anterior y unirse a la nueva
    socket.leave(salaAnterior);
    socket.join(nuevaSala);
    
    // Actualizar el estado del usuario
    usuario.sala = nuevaSala;
    usuarios.set(socket.id, usuario);

    // Avisar a la sala vieja y a la nueva sala
    io.to(salaAnterior).emit("mensajeSistema", `${usuario.nombre} dejó la sala`);
    io.to(nuevaSala).emit("mensajeSistema", `${usuario.nombre} se unió a la sala`);

    // Actualizar la lista general de usuarios para que todos vean quién está en dónde
    io.emit("usuariosActualizados", Array.from(usuarios.values()));
  });

  // El mensaje global ahora se transmite únicamente a la sala del usuario
  socket.on("mensajeGlobal", (data) => {
    const usuario = usuarios.get(socket.id);
    if (usuario && usuario.sala) {
      io.to(usuario.sala).emit("mensajeGlobal", {
        usuario: data.usuario,
        mensaje: data.mensaje,
        sala: usuario.sala, // Enviamos la sala de origen por si acaso
        hora: new Date().toLocaleTimeString()
      });
    }
  });

  socket.on("mensajePrivado", (data) => {
    io.to(data.destinoId).emit("mensajePrivado", {
      usuario: data.usuario,
      mensaje: data.mensaje,
      hora: new Date().toLocaleTimeString()
    });
  });

  socket.on("disconnect", () => {
    const usuario = usuarios.get(socket.id);
    if (usuario) {
      io.to(usuario.sala).emit("mensajeSistema", `${usuario.nombre} se desconectó`);
      usuarios.delete(socket.id);
    }
    io.emit("usuariosActualizados", Array.from(usuarios.values()));
    console.log("Usuario desconectado:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Servidor escuchando en puerto ${PORT}`);
});