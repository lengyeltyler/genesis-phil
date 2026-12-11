// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
/// Test-only token. Mode changes deliberately model unsafe token behavior.
contract LabToken {
 mapping(address=>uint256) public balanceOf;uint256 public mode;
 address public callback;bytes public payload;bool public reentered;
 function mint(address to,uint256 n) external {balanceOf[to]+=n;}
 function configure(uint256 m,address target,bytes calldata p) external {mode=m;callback=target;payload=p;reentered=false;}
 function transfer(address to,uint256 n) external returns(bool){
  require(balanceOf[msg.sender]>=n,"balance");balanceOf[msg.sender]-=n;balanceOf[to]+=n;
  if(mode==1)return false;
  if(mode==2)revert("token revert");
  if(mode==3)assembly {return(0,0)}
  if(mode==4)assembly {mstore(0,1) return(0,65536)}
  if(mode==5){(reentered,)=callback.call(payload);}
  if(mode==6)assembly {for {} 1 {} {}}
  return true;
 }
}
contract Receiver {
 uint256 public mode;address public callback;bytes public payload;bool public reentered;
 function configure(uint256 m,address target,bytes calldata p) external {mode=m;callback=target;payload=p;reentered=false;}
 receive() external payable {
  if(mode==1)revert("reject ETH");
  if(mode==2){(reentered,)=callback.call(payload);}
  if(mode==3)assembly {for {} 1 {} {}}
  if(mode==4)assembly {return(0,65536)}
 }
}
