// Laskuririvien kuvituskuvat. Olennainen on keskellä, koska puhelimessa reunat rajautuvat pois.

// Kuvituskuva: sandwich-seinän kerrokset ja lämpötilan lasku eristeen läpi.
export function Seinakerrokset() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#3a2f45" />
      <path d="M110 0H190V260H110Z" fill="#a9b5b9" /><path d="M190 0H320V260H190Z" fill="#e9c46a" /><path d="M320 0H365V260H320Z" fill="#6f7f86" />
      <path d="M190 40 320 80M190 120 320 80M190 120 320 160M190 200 320 160M190 200 320 240" stroke="#8a6f2c" strokeWidth="3" />
      <path d="M0 62H96L110 68 190 74 320 204 365 208 379 214H480" fill="none" stroke="#e0793c" strokeWidth="6" strokeLinejoin="round" />
    </svg>
  );
}

// Kantava seinä, raudoitusverkko ja pystykuorma.
export function SeinaKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#27343b" />
      <path d="M0 226H480V260H0Z" fill="#1c262b" />
      <path d="M130 74 156 56H376L350 74Z" fill="#cfd8da" /><path d="M350 74 376 56V210L350 228Z" fill="#a9b5b9" />
      <path d="M130 74H350V228H130Z" fill="#6f7f86" />
      <path d="M158 86V216M191 86V216M224 86V216M257 86V216M290 86V216M323 86V216" stroke="#e0793c" strokeWidth="5" />
      <path d="M142 104H338M142 136H338M142 168H338M142 200H338" stroke="#4b5a61" strokeWidth="4" />
      <path d="M190 8V42M253 8V42M316 8V42" stroke="#eef3f4" strokeWidth="5" />
      <path d="M190 54L180 36H200ZM253 54L243 36H263ZM316 54L306 36H326Z" fill="#eef3f4" />
    </svg>
  );
}

// Raudoitettu pilari anturan päällä.
export function PilariKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#2b3550" />
      <path d="M0 232H480V260H0Z" fill="#5a4a3c" /><path d="M150 204H330V240H150Z" fill="#a9b5b9" />
      <path d="M196 56H270V204H196Z" fill="#6f7f86" /><path d="M270 56 290 44V204H270Z" fill="#a9b5b9" /><path d="M196 56 216 44H290L270 56Z" fill="#cfd8da" />
      <path d="M202 74H264M202 96H264M202 118H264M202 140H264M202 162H264M202 184H264" stroke="#4b5a61" strokeWidth="4" />
      <path d="M208 60V204M233 60V204M258 60V204" stroke="#e0793c" strokeWidth="5" />
      <path d="M243 2V32" stroke="#eef3f4" strokeWidth="5" />
      <path d="M243 44L233 26H253Z" fill="#eef3f4" />
    </svg>
  );
}

// Kahdella tuella oleva palkki, haat ja tasainen kuorma.
export function PalkkiKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#23393d" />
      <path d="M50 98H430V178H50Z" fill="#6f7f86" />
      <path d="M72 106V170M100 106V170M128 106V170M164 106V170M202 106V170M240 106V170M278 106V170M316 106V170M352 106V170M380 106V170M408 106V170" stroke="#4b5a61" strokeWidth="4" />
      <path d="M60 110H420M60 166H420M130 154H350" stroke="#e0793c" strokeWidth="5" />
      <path d="M82 178 106 218H58ZM398 178 422 218H374Z" fill="#cfd8da" /><path d="M40 218H440" stroke="#cfd8da" strokeWidth="5" />
      <path d="M50 40H430" stroke="#eef3f4" strokeWidth="5" />
      <path d="M60 40V80M120 40V80M180 40V80M240 40V80M300 40V80M360 40V80M420 40V80" stroke="#eef3f4" strokeWidth="5" />
      <path d="M60 92L50 74H70ZM120 92L110 74H130ZM180 92L170 74H190ZM240 92L230 74H250ZM300 92L290 74H310ZM360 92L350 74H370ZM420 92L410 74H430Z" fill="#eef3f4" />
    </svg>
  );
}

// I-profiili, pääty poikkileikkauksena.
export function TeraspalkkiKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#3a2f45" />
      <path d="M190 80 490 35V135L190 180Z" fill="#55646b" /><path d="M190 180H240L540 135H490Z" fill="#a9b5b9" />
      <path d="M240 180 540 135V155L240 200ZM240 60 540 15V35L240 80Z" fill="#7d8c93" /><path d="M120 60H240L540 15H420Z" fill="#a9b5b9" />
      <path d="M120 60H240V80H190V180H240V200H120V180H170V80H120Z" fill="#cfd8da" />
      <path d="M96 130H264" stroke="#e0793c" strokeWidth="4" strokeDasharray="16 7 4 7" />
    </svg>
  );
}

// Teräspilari pohjalevyllä ja nurjahdusmuoto.
export function TeraspilariKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#2f3a2c" />
      <path d="M0 218H480V260H0Z" fill="#6f7f86" /><path d="M160 206H320V218H160Z" fill="#cfd8da" />
      <path d="M176 194V236M304 194V236" stroke="#4b5a61" strokeWidth="8" />
      <path d="M204 48H276V206H204Z" fill="#8d9ba1" /><path d="M204 48H218V206H204ZM262 48H276V206H262Z" fill="#cfd8da" />
      <path d="M240 48Q330 127 240 206" fill="none" stroke="#e0793c" strokeWidth="5" strokeDasharray="12 8" />
      <path d="M240 2V34" stroke="#eef3f4" strokeWidth="5" />
      <path d="M240 46L230 28H250Z" fill="#eef3f4" />
    </svg>
  );
}

// Betoniseinään kiinnitetty putkikannake ja kuorma sen päässä.
export function UlokeKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#2b3550" />
      <path d="M0 0H150V260H0Z" fill="#6f7f86" />
      <path d="M96 100H164M96 168H164" stroke="#e0793c" strokeWidth="7" />
      <path d="M150 76H166V192H150Z" fill="#eef3f4" />
      <path d="M166 108H330V160H166Z" fill="#a9b5b9" /><path d="M166 108H330V118H166Z" fill="#cfd8da" />
      <path d="M330 108 346 98V150L330 160Z" fill="#4b5a61" /><path d="M166 108 182 98H346L330 108Z" fill="#eef3f4" />
      <path d="M166 160V184L190 160ZM166 98V84L182 98Z" fill="#e0793c" />
      <path d="M306 26V84" stroke="#e0793c" strokeWidth="5" />
      <path d="M306 96L296 78H316Z" fill="#e0793c" />
    </svg>
  );
}

// Laatan kerrokset ja niiden paino.
export function OmapainoKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#3a2f45" />
      <path d="M90 116H390V130H90Z" fill="#c98d5a" /><path d="M90 130H390V152H90Z" fill="#a9b5b9" /><path d="M90 152H390V174H90Z" fill="#e9c46a" /><path d="M90 174H390V236H90Z" fill="#6f7f86" />
      <g fill="#3a2f45"><circle cx="130" cy="205" r="17" /><circle cx="185" cy="205" r="17" /><circle cx="240" cy="205" r="17" /><circle cx="295" cy="205" r="17" /><circle cx="350" cy="205" r="17" /></g>
      <path d="M130 36V98M185 36V98M240 36V98M295 36V98M350 36V98" stroke="#e0793c" strokeWidth="5" />
      <path d="M130 110L120 92H140ZM185 110L175 92H195ZM240 110L230 92H250ZM295 110L285 92H305ZM350 110L340 92H360Z" fill="#e0793c" />
    </svg>
  );
}

// Tuulenpaine kasvaa rakennuksen korkeuden mukana.
export function TuuliKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#23393d" />
      <path d="M0 226H480V260H0Z" fill="#1c2f32" />
      <path d="M230 40H350V226H230Z" fill="#a9b5b9" /><path d="M350 40 384 56V226H350Z" fill="#6f7f86" />
      <g fill="#2d484d"><path d="M248 60H274V82H248ZM306 60H332V82H306ZM248 102H274V124H248ZM306 102H332V124H306ZM248 144H274V166H248ZM306 144H332V166H306ZM248 186H274V208H248ZM306 186H332V208H306Z" /></g>
      <path d="M96 48Q112 150 172 226" fill="none" stroke="#eef3f4" strokeWidth="4" />
      <path d="M98 58H210M106 98H210M120 138H210M142 178H210" stroke="#e0793c" strokeWidth="5" />
      <path d="M222 58L204 48V68ZM222 98L204 88V108ZM222 138L204 128V148ZM222 178L204 168V188Z" fill="#e0793c" />
    </svg>
  );
}

// Lumi harjakatolla ja lumihiutaleet.
export function LumiKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#2b3550" />
      <path d="M0 230H480V260H0Z" fill="#cfd8da" />
      <path d="M130 142H350V230H130Z" fill="#6f7f86" /><path d="M240 76 376 152H104Z" fill="#a9b5b9" />
      <path d="M240 44Q250 44 262 52L388 130Q396 142 376 152L240 78 104 152Q84 142 92 130L218 52Q230 44 240 44Z" fill="#eef3f4" />
      <path d="M216 176H264V230H216Z" fill="#2b3550" />
      <g fill="#eef3f4"><circle cx="60" cy="50" r="6" /><circle cx="120" cy="84" r="5" /><circle cx="150" cy="30" r="6" /><circle cx="196" cy="20" r="5" /><circle cx="300" cy="28" r="6" /><circle cx="346" cy="66" r="5" /><circle cx="410" cy="40" r="6" /><circle cx="430" cy="110" r="5" /><circle cx="44" cy="126" r="5" /></g>
    </svg>
  );
}

// Maanpaine kasvaa syvyyden mukana kellarin seinää vasten.
export function MaanpaineKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#27343b" />
      <path d="M0 54H262V260H0Z" fill="#5a4a3c" /><path d="M0 54H262V64H0Z" fill="#6d7d3c" /><path d="M0 222H480V260H0Z" fill="#4a3c30" />
      <path d="M262 26H300V222H262Z" fill="#a9b5b9" /><path d="M232 200H480V222H232Z" fill="#6f7f86" /><path d="M300 26H480V44H300Z" fill="#6f7f86" />
      <path d="M254 66 132 194H254" fill="none" stroke="#eef3f4" strokeWidth="4" />
      <path d="M216 102H244M188 130H244M162 158H244M138 184H244" stroke="#e0793c" strokeWidth="5" />
      <path d="M256 102L238 92V112ZM256 130L238 120V140ZM256 158L238 148V168ZM256 184L238 174V194Z" fill="#e0793c" />
    </svg>
  );
}

// Maanvarainen laatta, eriste ja sepeli sekä lämpövirta maahan.
export function AlapohjaKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#3a2f45" />
      <path d="M0 92H480V122H0Z" fill="#a9b5b9" /><path d="M0 122H480V172H0Z" fill="#e9c46a" />
      <path d="M0 122 40 172 80 122 120 172 160 122 200 172 240 122 280 172 320 122 360 172 400 122 440 172 480 122" fill="none" stroke="#8a6f2c" strokeWidth="3" />
      <path d="M0 172H480V206H0Z" fill="#6f7f86" /><path d="M0 206H480V260H0Z" fill="#5a4a3c" />
      <g fill="#4b5a61"><circle cx="40" cy="190" r="8" /><circle cx="90" cy="186" r="7" /><circle cx="135" cy="193" r="8" /><circle cx="190" cy="187" r="7" /><circle cx="225" cy="194" r="7" /><circle cx="272" cy="188" r="8" /><circle cx="318" cy="193" r="7" /><circle cx="370" cy="187" r="8" /><circle cx="425" cy="192" r="7" /></g>
      <path d="M84 0H116V92H84Z" fill="#cfd8da" />
      <path d="M180 30V224M250 30V224M320 30V224" stroke="#e0793c" strokeWidth="5" />
      <path d="M180 236L170 218H190ZM250 236L240 218H260ZM320 236L310 218H330Z" fill="#e0793c" />
    </svg>
  );
}

// Ristikkokatto, puhallusvilla ja lämpövirta ylös.
export function YlapohjaKuva() {
  return (
    <svg viewBox="0 0 480 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="260" fill="#2b3550" />
      <path d="M60 150H420V196H60Z" fill="#e9c46a" /><path d="M60 162Q80 150 100 162T140 162T180 162T220 162T260 162T300 162T340 162T380 162T420 162" fill="none" stroke="#8a6f2c" strokeWidth="3" />
      <path d="M240 40 60 196H420ZM150 118 180 196 240 40 300 196 330 118" fill="none" stroke="#c98d5a" strokeWidth="9" strokeLinejoin="round" />
      <path d="M240 22 28 206" stroke="#cfd8da" strokeWidth="8" /><path d="M240 22 452 206" stroke="#cfd8da" strokeWidth="8" />
      <path d="M60 200H420V212H60Z" fill="#a9b5b9" /><path d="M80 212H104V260H80ZM376 212H400V260H376Z" fill="#6f7f86" />
      <path d="M210 250V132M270 250V132" stroke="#e0793c" strokeWidth="5" /><path d="M210 116 200 134H220ZM270 116 260 134H280Z" fill="#e0793c" />
    </svg>
  );
}
