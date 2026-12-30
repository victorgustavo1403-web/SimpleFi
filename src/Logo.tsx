/**
 * O "S" serifado do título com a esfera laranja da escultura apoiada na base, sem fundo: a letra segue a cor do tema.
 * Desenho tirado da letra Newsreader (licença OFL). No ícone do app (public/icone.svg) ele fica sobre uma folha preta.
 */
export function Logo() {
  return (
    <svg className="logo" viewBox="8.5 8.5 47 47" aria-hidden="true">
      <g transform="translate(19.516 51.244) scale(0.0262)">
        <path fill="currentColor" transform="scale(1 -1)" d="M978 1367 840 1390 965 1495H984L1058 1009L1028 1003L815 1342L897 1243Q819 1319 739 1354Q659 1390 574 1390Q450 1390 395 1333Q341 1277 341 1187Q341 1123 370 1080Q400 1037 452 1007Q503 978 569 954Q635 931 707 907Q780 882 851 850Q923 817 982 767Q1041 718 1077 642Q1113 567 1113 456Q1113 310 1034 201Q955 93 823 34Q691 -25 531 -25Q424 -25 337 -12Q250 2 156 37L74 440H106L381 22L204 138Q294 89 366 62Q438 35 517 35Q638 35 717 70Q796 105 835 168Q873 231 873 315Q873 397 837 450Q801 503 742 538Q683 573 612 599Q540 625 469 651Q398 677 334 708Q270 739 220 783Q170 826 142 889Q113 952 113 1041Q113 1168 176 1261Q239 1354 355 1404Q471 1455 627 1455Q727 1455 809 1434Q890 1413 978 1367Z" />
        <circle cx="88" cy="-222" r="248" fill="#fa5234" />
      </g>
    </svg>
  );
}

/** O nome, na mesma letra do título: "Simple" reto, "Fi." em itálico laranja */
export const Nome = () => <span className="marca">Simple<em>Fi.</em></span>;
