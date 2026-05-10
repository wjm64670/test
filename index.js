require("dotenv").config();

const {
    Client,
    GatewayIntentBits,
    PermissionsBitField,
    ChannelType,
    EmbedBuilder
} = require("discord.js");

const { DisTube } = require("distube");
const { YouTubePlugin } = require("@distube/youtube");
const { SpotifyPlugin } = require("@distube/spotify");

const express = require("express");

// 🟢 Supabase
const supabase = require("./supabase");

const app = express();

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ]
});

const distube = new DisTube(client, {
    plugins: [
        new YouTubePlugin(),
        new SpotifyPlugin()
    ]
});

const PREFIX = "!";
const cooldown = new Map();

client.once("ready", async () => {
    console.log(`${client.user.tag} شغال`);

    client.user.setPresence({
        activities: [{ name: "Music 🎵" }],
        status: "online"
    });
});

// 👋 Welcome
client.on("guildMemberAdd", async (member) => {
    const channel = member.guild.systemChannel;
    if (channel) channel.send(`👋 Welcome ${member}`);
});

client.on("messageCreate", async (message) => {

    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    // 🛡️ Anti spam
    const now = Date.now();
    const last = cooldown.get(message.author.id);

    if (last && now - last < 2000) return;
    cooldown.set(message.author.id, now);

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
    const cmd = args.shift().toLowerCase();

    // 💰 ECONOMY + XP
    if (!message.author.bot) {

        const { data } = await supabase
            .from("users")
            .select("*")
            .eq("id", message.author.id)
            .single();

        if (!data) {

            await supabase.from("users").insert({
                id: message.author.id,
                coins: 1,
                xp: 1,
                level: 0
            });

        } else {

            const xp = data.xp + 1;
            const coins = data.coins + 1;
            const level = Math.floor(xp / 100);

            await supabase
                .from("users")
                .update({ xp, coins, level })
                .eq("id", message.author.id);
        }
    }

    // 💰 BALANCE
    if (cmd === "balance") {

        const { data } = await supabase
            .from("users")
            .select("*")
            .eq("id", message.author.id)
            .single();

        message.reply(`💰 Coins: ${data?.coins || 0}`);
    }

    // 📊 LEVEL
    if (cmd === "level") {

        const { data } = await supabase
            .from("users")
            .select("*")
            .eq("id", message.author.id)
            .single();

        message.reply(`📊 Level: ${data?.level || 0} | XP: ${data?.xp || 0}`);
    }

    // 💸 ADD COINS
    if (cmd === "addcoins") {

        if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator))
            return;

        const member = message.mentions.members.first();
        const amount = parseInt(args[1]);

        if (!member || !amount)
            return message.reply("!addcoins @user amount");

        const { data } = await supabase
            .from("users")
            .select("*")
            .eq("id", member.id)
            .single();

        await supabase.from("users").upsert({
            id: member.id,
            coins: (data?.coins || 0) + amount,
            xp: data?.xp || 0,
            level: data?.level || 0
        });

        message.channel.send(`💰 Added ${amount}`);
    }

    // 🎵 MUSIC
    if (cmd === "play") {

        const voice = message.member.voice.channel;
        if (!voice) return message.reply("ادخل فويس");

        const song = args.join(" ");
        if (!song) return message.reply("اكتب اسم اغنية");

        distube.play(voice, song, {
            member: message.member,
            textChannel: message.channel
        });
    }

    if (cmd === "skip") {
        distube.skip(message);
        message.channel.send("⏭️ Skip");
    }

    if (cmd === "stop") {
        distube.stop(message);
        message.channel.send("⏹️ Stop");
    }

    if (cmd === "leave") {
        distube.voices.leave(message.guild);
        message.channel.send("👋 Left");
    }

    // 🗑️ CLEAR
    if (cmd === "clear") {

        if (!message.member.permissions.has(PermissionsBitField.Flags.ManageMessages))
            return;

        const amount = parseInt(args[0]);

        if (!amount || amount > 100)
            return message.reply("1 - 100");

        await message.channel.bulkDelete(amount, true);
    }

    // 🔨 BAN
    if (cmd === "ban") {

        if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers))
            return;

        const member = message.mentions.members.first();
        if (!member) return;

        await member.ban();
        message.channel.send(`🔨 ${member.user.tag} banned`);
    }

    // 👢 KICK
    if (cmd === "kick") {

        if (!message.member.permissions.has(PermissionsBitField.Flags.KickMembers))
            return;

        const member = message.mentions.members.first();
        if (!member) return;

        await member.kick();
        message.channel.send(`👢 ${member.user.tag} kicked`);
    }

    // 🔇 MUTE
    if (cmd === "mute") {

        if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers))
            return;

        const member = message.mentions.members.first();
        if (!member) return;

        await member.timeout(60 * 60 * 1000, "Muted");
        message.channel.send("🔇 Muted 1h");
    }

    // 🎫 TICKET
    if (cmd === "ticket") {

        const existing = message.guild.channels.cache.find(
            c => c.name === `ticket-${message.author.id.slice(0, 5)}`
        );

        if (existing)
            return message.reply("عندك تيكت مفتوح");

        const channel = await message.guild.channels.create({
            name: `ticket-${message.author.id.slice(0, 5)}`,
            type: ChannelType.GuildText
        });

        channel.send(`🎫 ${message.author}`);
    }

    // 🔒 LOCK
    if (cmd === "lock") {

        await message.channel.permissionOverwrites.edit(
            message.guild.roles.everyone,
            { SendMessages: false }
        );

        message.channel.send("🔒 Locked");
    }

    // 🔓 UNLOCK
    if (cmd === "unlock") {

        await message.channel.permissionOverwrites.edit(
            message.guild.roles.everyone,
            { SendMessages: true }
        );

        message.channel.send("🔓 Unlocked");
    }

    // 📜 HELP
    if (cmd === "help") {

        const embed = new EmbedBuilder()
            .setTitle("📜 Commands")
            .setColor("Green")
            .setDescription(`
🎵 !play !skip !stop
💰 !balance !level
💸 !addcoins

🛡️ !ban !kick !mute
🗑️ !clear
🎫 !ticket
🔒 !lock !unlock
        `);

        message.channel.send({ embeds: [embed] });
    }
});

// 🎵 events
distube
    .on("playSong", (queue, song) => {
        queue.textChannel.send(`🎶 Playing: ${song.name}`);
    })
    .on("addSong", (queue, song) => {
        queue.textChannel.send(`➕ Added: ${song.name}`);
    })
    .on("error", (channel, error) => {
        console.log(error);
        channel.send("❌ Error");
    });

// 🌐 web server
app.get("/", (req, res) => {
    res.send("Bot Online");
});

app.listen(3000, () => {
    console.log("Web Server Running");
});

// 🤖 login
client.login(process.env.TOKEN);