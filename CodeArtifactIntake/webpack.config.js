const path = require("path");
const CopyPlugin = require("copy-webpack-plugin");
const ZipPlugin = require("zip-webpack-plugin");

module.exports = {
  entry: "./src/index.ts",
  target: "web",
  externals: { siyuan: "commonjs siyuan" },
  devtool: "source-map",
  resolve: { extensions: [".ts", ".js"] },
  module: {
    rules: [{ test: /\.ts$/, use: "ts-loader", exclude: /node_modules/ }],
  },
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "index.js",
    libraryTarget: "commonjs2",
    clean: true,
  },
  plugins: [
    new CopyPlugin({
      patterns: [
        { from: "plugin.json", to: "plugin.json" },
        { from: "README.md", to: "README.md" },
        { from: "index.css", to: "index.css" },
        { from: "i18n", to: "i18n" },
      ],
    }),
    new ZipPlugin({
      path: path.resolve(__dirname, "dist"),
      filename: "package.zip",
      include: [
        /index\.js$/,
        /index\.css$/,
        /plugin\.json$/,
        /README\.md$/,
        /i18n\//,
      ],
    }),
  ],
};
