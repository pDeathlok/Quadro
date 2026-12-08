export default {
  base:'./',
  esbuild:{jsx:'automatic'},
  build:{modulePreload:false, cssCodeSplit:false, assetsInlineLimit:100000},
};
