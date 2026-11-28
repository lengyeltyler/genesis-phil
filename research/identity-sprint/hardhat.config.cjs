const archive = process.env.PHIL_ARCHIVE_RPC;
const block = Number(process.env.PHIL_FORK_BLOCK);
if (archive && (!Number.isSafeInteger(block) || block <= 0)) {
  throw new Error('Set PHIL_FORK_BLOCK to an explicit post-launch archive block.');
}
module.exports = {
  solidity: '0.8.26',
  networks: { hardhat: {
    chainId: 1,
    ...(archive ? { forking: { url: archive, blockNumber: block } } : {}),
  } },
};
