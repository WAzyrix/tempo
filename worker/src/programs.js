export const CYBER_PATH = [
  { module: "Linux", title: "Linux Fundamentals Part 1", goal: "Navigation, fichiers, commandes de base", res: "TryHackMe — Linux Fundamentals Part 1" },
  { module: "Linux", title: "Linux Fundamentals Part 2 & 3", goal: "Permissions, processus, cron, paquets, logs", res: "TryHackMe — Linux Fundamentals Part 2 puis Part 3" },
  { module: "Linux", title: "Bandit niveaux 0 à 10", goal: "SSH, find, grep, fichiers cachés, encodages", res: "OverTheWire — Bandit (bandit0 → bandit10)" },
  { module: "Linux", title: "Bandit niveaux 11 à 20", goal: "Pipes, rot13, compression, clés SSH, ports locaux", res: "OverTheWire — Bandit (bandit11 → bandit20)" },
  { module: "Réseau", title: "Modèle OSI et TCP/IP", goal: "Savoir placer chaque protocole sur sa couche", res: "TryHackMe — OSI Model + Packets & Frames" },
  { module: "Réseau", title: "Sous-réseaux et CIDR", goal: "Calculer réseau/broadcast/plage d'un /x de tête", res: "subnettingpractice.com — 20 exos par session" },
  { module: "Réseau", title: "DNS en détail", goal: "Types d'enregistrements, résolution, dig/nslookup", res: "TryHackMe — DNS in Detail" },
  { module: "Réseau", title: "HTTP en détail", goal: "Méthodes, codes, headers, cookies", res: "TryHackMe — HTTP in Detail" },
  { module: "Réseau", title: "Wireshark : les bases", goal: "Filtres d'affichage, suivre un flux TCP", res: "TryHackMe — Wireshark: The Basics" },
  { module: "Scripting", title: "Bash scripting", goal: "Variables, boucles, conditions, scripts d'automatisation", res: "TryHackMe — Bash Scripting" },
  { module: "Scripting", title: "Scanner de ports en Python", goal: "Coder un scanner TCP multi-thread avec socket", res: "Projet perso — réutilise ce que tu sais en sockets TCP" },
  { module: "Scripting", title: "Banner grabbing + scan de sous-réseau", goal: "Ajouter la récup de bannières et le scan d'une plage /24", res: "Projet perso — suite du scanner" },
  { module: "Recon", title: "Reconnaissance passive", goal: "whois, dig, DNSDumpster, Shodan", res: "TryHackMe — Passive Reconnaissance" },
  { module: "Recon", title: "Reconnaissance active", goal: "ping, traceroute, telnet, nc", res: "TryHackMe — Active Reconnaissance" },
  { module: "Recon", title: "Nmap : découverte d'hôtes", goal: "ARP/ICMP/TCP discovery, -sn", res: "TryHackMe — Nmap Live Host Discovery" },
  { module: "Recon", title: "Nmap : scans de ports", goal: "-sS, -sT, -sU, -p-, timing", res: "TryHackMe — Nmap Basic Port Scans + Advanced Port Scans" },
  { module: "Recon", title: "Nmap : services et scripts", goal: "-sV, -O, NSE, sortie des résultats", res: "TryHackMe — Nmap Post Port Scans" },
  { module: "Recon", title: "Énumération web", goal: "gobuster/ffuf, sous-domaines, vhosts", res: "TryHackMe — Content Discovery + Subdomain Enumeration" },
  { module: "Web", title: "Burp Suite : les bases", goal: "Proxy, Repeater, Intruder", res: "TryHackMe — Burp Suite: The Basics" },
  { module: "Web", title: "Injections SQL", goal: "UNION, blind, contournement de login", res: "PortSwigger Web Security Academy — SQL injection (labs Apprentice)" },
  { module: "Web", title: "Authentification", goal: "Brute force, logique cassée, 2FA faible", res: "PortSwigger Web Security Academy — Authentication" },
  { module: "Web", title: "Path traversal et injection de commandes", goal: "Lire des fichiers, exécuter des commandes", res: "PortSwigger Web Security Academy — Path traversal + OS command injection" },
  { module: "Web", title: "Contrôle d'accès / IDOR", goal: "Escalade horizontale et verticale", res: "PortSwigger Web Security Academy — Access control" },
  { module: "Web", title: "Upload de fichiers", goal: "Webshell, contournement d'extensions", res: "PortSwigger Web Security Academy — File upload vulnerabilities" },
  { module: "Web", title: "XSS", goal: "Reflected, stored, DOM", res: "PortSwigger Web Security Academy — Cross-site scripting" },
  { module: "Web", title: "SSRF et CSRF", goal: "Comprendre et exploiter les deux", res: "PortSwigger Web Security Academy — SSRF + CSRF" },
  { module: "Exploitation", title: "Metasploit : intro", goal: "msfconsole, search, use, options", res: "TryHackMe — Metasploit: Introduction" },
  { module: "Exploitation", title: "Metasploit : exploitation et Meterpreter", goal: "Payloads, sessions, post-exploitation", res: "TryHackMe — Metasploit: Exploitation + Meterpreter" },
  { module: "Exploitation", title: "Attaques de mots de passe", goal: "Hydra, John, hashcat, wordlists", res: "TryHackMe — Hydra + John the Ripper: The Basics" },
  { module: "Exploitation", title: "Reverse shells", goal: "nc, stabiliser un shell, upgrade TTY", res: "TryHackMe — What the Shell?" },
  { module: "Pratique", title: "Starting Point Tier 0", goal: "Premières machines guidées", res: "Hack The Box — Starting Point Tier 0" },
  { module: "Pratique", title: "Starting Point Tier 1", goal: "Machines guidées niveau 2", res: "Hack The Box — Starting Point Tier 1" },
  { module: "Pratique", title: "Box : Vulnversity", goal: "Recon → upload → privesc SUID", res: "TryHackMe — Vulnversity" },
  { module: "Pratique", title: "Box : Basic Pentesting 2", goal: "Finir le lab VulnHub que t'as monté", res: "VulnHub — Basic Pentesting 2 (ton lab Debian)" },
  { module: "Privesc", title: "Élévation de privilèges Linux", goal: "SUID, sudo -l, cron, capabilities, GTFOBins", res: "TryHackMe — Linux PrivEsc" },
  { module: "Privesc", title: "Élévation de privilèges Windows", goal: "Services, tokens, creds stockés", res: "TryHackMe — Windows PrivEsc" },
  { module: "Pratique", title: "Box : Blue + Kenobi", goal: "EternalBlue, SMB, NFS, ProFTPd", res: "TryHackMe — Blue + Kenobi" },
  { module: "Pratique", title: "Starting Point Tier 2", goal: "Chaînes d'exploitation complètes", res: "Hack The Box — Starting Point Tier 2" },
  { module: "Pivoting & AD", title: "Pivoting", goal: "Tunnels SSH, proxychains, chisel", res: "TryHackMe — Wreath (première partie)" },
  { module: "Pivoting & AD", title: "Active Directory : les bases", goal: "Domaines, GPO, Kerberos vs NTLM", res: "TryHackMe — Active Directory Basics" },
  { module: "Pivoting & AD", title: "Attaquer un AD", goal: "Énumération, kerberoasting, BloodHound", res: "TryHackMe — Breaching Active Directory" },
  { module: "eJPT", title: "Parcours officiel eJPT", goal: "Suivre le parcours de prépa officiel", res: "INE — Penetration Testing Student (PTS)" },
  { module: "eJPT", title: "Box facile HTB : Lame", goal: "Recon et exploit en autonomie, sans writeup", res: "Hack The Box — Lame (retired)" },
  { module: "eJPT", title: "Box facile HTB : Jerry", goal: "Tomcat, déploiement WAR", res: "Hack The Box — Jerry (retired)" },
  { module: "eJPT", title: "Mini-examen blanc", goal: "4h chrono sur un réseau de boxes, prise de notes propre", res: "TryHackMe — Wreath complet ou 3 boxes faciles d'affilée" },
];

export function cyberLesson(index) {
  if (index < CYBER_PATH.length) return { index, total: CYBER_PATH.length, ...CYBER_PATH[index] };
  const k = index - CYBER_PATH.length;
  return {
    index,
    total: CYBER_PATH.length,
    module: "Entraînement",
    title: k % 2 === 0 ? "Box Hack The Box facile" : "CTF / challenge du moment",
    goal: "Garder le rythme : une machine en autonomie, writeup perso à la fin",
    res: k % 2 === 0 ? "Hack The Box — machine Easy de ton choix" : "TryHackMe — room du moment ou CTF en ligne",
  };
}

const PULL = (max, week) => {
  if (max <= 2) return week < 3
    ? { name: "Tractions négatives (descente 4-5 s)", sets: 4, reps: "3", rest: 90 }
    : { name: "Tractions avec élastique", sets: 4, reps: "5", rest: 90 };
  if (max <= 5) return { name: "Tractions strictes", sets: 5, reps: String(Math.max(1, max - 1)), rest: 120, note: "Termine avec 1 série de négatives jusqu'à l'échec" };
  if (max <= 10) return { name: "Tractions strictes", sets: 4, reps: String(Math.max(3, max - 2)), rest: 120 };
  return { name: "Tractions lestées (10 kg)", sets: 4, reps: "5", rest: 150 };
};

function progress(base, week, cap) {
  const step = Math.floor(week / 2);
  return Math.min(cap, base + step);
}

export function workout({ slot, week, pullMax, travel }) {
  const deload = week % 6 === 5;
  const w = week % 6;
  const setAdj = (s) => (deload ? Math.max(2, s - 1) : s);

  let title, items;
  if (travel) {
    title = "Séance sans matos";
    items = [
      { name: "Pompes", sets: 4, reps: String(progress(10, w, 20)), rest: 60 },
      { name: "Pike push-ups", sets: 3, reps: String(progress(6, w, 12)), rest: 60 },
      { name: "Squats", sets: 4, reps: String(progress(20, w, 30)), rest: 60 },
      { name: "Fentes arrière", sets: 3, reps: `${progress(10, w, 15)}/jambe`, rest: 60 },
      { name: "Superman", sets: 3, reps: "15", rest: 45 },
      { name: "Gainage planche", sets: 3, reps: `${progress(40, w * 5, 75)} s`, rest: 45 },
    ];
  } else if (slot % 3 === 0) {
    title = "A — Poussée + gainage";
    items = [
      { name: "Pompes sur barres de pompes", sets: 4, reps: String(progress(10, w, 18)), rest: 75 },
      { name: "Dips entre deux chaises", sets: 3, reps: String(progress(8, w, 15)), rest: 90 },
      { name: "Pike push-ups", sets: 3, reps: String(progress(6, w, 12)), rest: 75 },
      { name: "Écartés à l'élastique", sets: 3, reps: "15", rest: 60 },
      { name: "Gainage planche", sets: 3, reps: `${progress(40, w * 5, 75)} s`, rest: 45 },
    ];
  } else if (slot % 3 === 1) {
    title = "B — Tirage + jambes";
    items = [
      PULL(pullMax, w),
      { name: "Rowing unilatéral (poids 10 kg)", sets: 3, reps: `${progress(10, w, 15)}/bras`, rest: 60 },
      { name: "Goblet squat (poids 10 kg)", sets: 4, reps: String(progress(12, w, 20)), rest: 75 },
      { name: "Fentes arrière", sets: 3, reps: `${progress(10, w, 14)}/jambe`, rest: 60 },
      { name: "Relevés de genoux suspendu", sets: 3, reps: String(progress(8, w, 15)), rest: 60 },
    ];
  } else {
    title = "C — Full body";
    items = [
      { ...PULL(pullMax, w), sets: 3 },
      { name: "Pompes", sets: 3, reps: String(progress(12, w, 20)), rest: 60 },
      { name: "Squat bulgare (poids 10 kg)", sets: 3, reps: `${progress(8, w, 12)}/jambe`, rest: 75 },
      { name: "Burpees", sets: 3, reps: String(progress(8, w, 12)), rest: 60 },
      { name: "Hollow hold", sets: 3, reps: `${progress(20, w * 5, 45)} s`, rest: 45 },
    ];
  }
  return {
    title,
    deload,
    warmup: "5 min : rotations d'épaules, 20 jumping jacks, 10 squats, 10 pompes faciles, 20 s de suspension",
    items: items.map((i) => ({ ...i, sets: setAdj(i.sets) })),
    cooldown: "3 min : étirements pecs, dos, ischios",
  };
}

export function revisionContent(subject, test) {
  if (test) {
    return {
      title: `Révision DS — ${subject}`,
      steps: [
        "Relis le cours des derniers chapitres et surligne ce qui tombe souvent",
        "Refais 2-3 exos corrigés sans regarder la correction",
        "Fais une fiche d'une page avec formules / définitions",
      ],
    };
  }
  return {
    title: `Révision — ${subject}`,
    steps: [
      "Relis le dernier cours vu en classe",
      "Note ce que t'as pas compris pour demander au prof",
      "Un exo rapide pour vérifier",
    ],
  };
}
