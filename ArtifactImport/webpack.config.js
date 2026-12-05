const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');
const FinalPackage = require('./scripts/package-plugin.cjs');
module.exports = {
  entry: './src/index.ts', target: 'electron-renderer',
  externals: {siyuan: 'commonjs siyuan', electron: 'commonjs electron'},
  resolve: {extensions: ['.ts', '.js']},
  module: {rules: [{test: /\.ts$/, use: 'ts-loader', exclude: /node_modules/}]},
  output: {path: path.resolve(__dirname, 'dist'), filename: 'index.js', libraryTarget: 'commonjs2', clean: true},
  plugins: [new CopyPlugin({patterns: ['plugin.json','README.md','SETUP.md','CAPABILITIES.md','VERIFICATION.md','PACKAGING.md','index.css',{from:'i18n',to:'i18n'}, {from:'worker',to:'worker',globOptions:{ignore:['**/__pycache__/**','**/tests/**']}}, {from:'scripts/setup.ps1',to:'setup.ps1'}]}),
    new FinalPackage()]
};
