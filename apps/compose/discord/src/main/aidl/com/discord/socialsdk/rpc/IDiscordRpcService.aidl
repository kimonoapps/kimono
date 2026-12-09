// The Discord app's own service for apps' activity (its Social SDK), as antisocialcord-kt (MIT) describes it.
package com.discord.socialsdk.rpc;

import com.discord.socialsdk.rpc.IDiscordRpcCallback;
import com.discord.socialsdk.rpc.IDiscordRpcConnection;

interface IDiscordRpcService {
    IDiscordRpcConnection connect(long applicationId, String version, IDiscordRpcCallback callback);
}
